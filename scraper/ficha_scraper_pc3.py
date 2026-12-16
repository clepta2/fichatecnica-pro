#!/usr/bin/env python3
"""Scraper incremental de fichas tecnicas para rodar no PC3 (IP residencial).

Desenho anti-429 (o problema que derrubou a coleta a partir da VM):
- 1 requisicao por vez, intervalo minimo com jitter (padrao 5-9 s).
- Cache em disco por nid: pagina ja coletada NUNCA e rebuscada; 404 fica
  em cache negativo por 30 dias; revalidacao usa ETag/Last-Modified.
- 429 ou pagina "Verify" (bot check): para a rodada na hora, grava
  cooldown (Retry-After ou 24 h) e nao tenta de novo antes dele.
  Nao contorna bot check, nao rotaciona proxy/IP, nao resolve captcha.
- 5xx/erro de rede: backoff exponencial curto (30/120/600 s), max 3.
- Teto de requisicoes por rodada (padrao 120) e descoberta incremental:
  so nid acima do maximo conhecido + gaps registrados.

Uso no PC3:
  python3 ficha_scraper_pc3.py --base-dir ~/ozpro-cron-jobs/ficha --dry-run
  python3 ficha_scraper_pc3.py --base-dir ~/ozpro-cron-jobs/ficha --publicar
Publicacao KV exige FICHA_CF_TOKEN/FICHA_CF_ACCOUNT/FICHA_KV_NAMESPACE no
ambiente (arquivo de ambiente do cron, nunca token dentro do script).
"""
import argparse, hashlib, html, json, os, random, re, sys, time
import urllib.error, urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

FONTE = "https://www.tudocelular.com"
LISTAGEM = FONTE + "/celulares/fichas-tecnicas.html"
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
ARQUIVOS = ["fichas-catalogo.js", "fichas-detalhes.js",
            "fichas-imagens.js", "fichas-data.js"]


class BloqueioFonte(Exception):
    """429/bot check: encerrar a rodada e respeitar cooldown."""


def agora():
    return datetime.now(timezone.utc).isoformat()


def decodificar(bruto, headers=None):
    """Decodifica pelo charset declarado (a fonte serve iso-8859-1).

    Ler iso-8859-1 como utf-8 envenenava o cache com U+FFFD nos rotulos
    acentuados (Dimensoes, Camera, Memoria...) e nas specs.
    """
    charset = None
    if headers is not None:
        try:
            charset = headers.get_content_charset()
        except Exception:
            charset = None
    if not charset:
        m = re.search(rb'charset=["\']?([\w-]+)', bruto[:4096], re.I)
        charset = m.group(1).decode("ascii", "replace") if m else "utf-8"
    try:
        texto = bruto.decode(charset, "replace")
    except (LookupError, UnicodeDecodeError):
        texto = bruto.decode("utf-8", "replace")
    if "�" in texto:  # charset declarado errado: tenta iso-8859-1
        alt = bruto.decode("iso-8859-1", "replace")
        if alt.count("�") < texto.count("�"):
            return alt
    return texto


class Coletor:
    def __init__(self, base, min_intervalo, max_req, rng=None, opener=None,
                 dormir=time.sleep, relogio=time.time):
        self.base = Path(base)
        self.cache = self.base / "cache-html"
        self.cache.mkdir(parents=True, exist_ok=True)
        self.min_intervalo = min_intervalo
        self.max_req = max_req
        self.feitas = 0
        self.ultima = 0.0
        self.rng = rng or random.Random()
        self.opener = opener or urllib.request.build_opener()
        self.dormir = dormir
        self.relogio = relogio
        self.cooldown_file = self.base / "cooldown.json"

    # -- cooldown persistente entre rodadas -------------------------------
    def cooldown_restante(self):
        if not self.cooldown_file.exists():
            return 0
        try:
            ate = json.loads(self.cooldown_file.read_text())["ate_epoch"]
        except Exception:
            return 0
        return max(0, ate - self.relogio())

    def gravar_cooldown(self, segundos, motivo):
        self.cooldown_file.write_text(json.dumps(
            {"ate_epoch": self.relogio() + segundos, "motivo": motivo,
             "gravado_em": agora()}, ensure_ascii=False))

    # -- ritmo -------------------------------------------------------------
    def _esperar_ritmo(self):
        alvo = self.min_intervalo + self.rng.uniform(0, self.min_intervalo * 0.8)
        espera = self.ultima + alvo - self.relogio()
        if espera > 0:
            self.dormir(espera)

    def _retry_after(self, headers):
        valor = headers.get("Retry-After") if headers else None
        if not valor:
            return 24 * 3600
        if valor.isdigit():
            return max(60, int(valor))
        try:
            dt = parsedate_to_datetime(valor)
            return max(60, dt.timestamp() - self.relogio())
        except Exception:
            return 24 * 3600

    def marcar_revalidar(self, chave):
        meta_f = self.cache / (chave + ".json")
        meta = {}
        if meta_f.exists():
            try:
                meta = json.loads(meta_f.read_text())
            except Exception:
                meta = {}
        meta["revalidar"] = True
        meta_f.write_text(json.dumps(meta, ensure_ascii=False))

    # -- fetch com cache ----------------------------------------------------
    def buscar(self, url, chave, forcar=False):
        """Retorna (status, texto). Cache hit nao gasta requisicao.

        forcar=True ignora o cache (e os condicionais ETag/Last-Modified):
        usado para preencher ficha que entrou com specs vazias, cujo HTML
        em cache pode estar com charset quebrado (iso-8859-1 lido como
        utf-8) e nao pode voltar via 304.
        """
        meta_f = self.cache / (chave + ".json")
        corpo_f = self.cache / (chave + ".html")
        meta = {}
        if meta_f.exists() and not forcar:
            meta = json.loads(meta_f.read_text())
            if meta.get("status") == 404 and \
                    self.relogio() - meta.get("em_epoch", 0) < 30 * 86400:
                return 404, ""
            if meta.get("status") == 200 and corpo_f.exists() and \
                    not meta.get("revalidar"):
                return 200, corpo_f.read_text(errors="replace")
        if self.feitas >= self.max_req:
            raise BloqueioFonte("teto de requisicoes da rodada atingido")
        restante = self.cooldown_restante()
        if restante > 0:
            raise BloqueioFonte(f"cooldown ativo por mais {int(restante)}s")
        headers = {"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9",
                   "Accept": "text/html"}
        if meta.get("etag"):
            headers["If-None-Match"] = meta["etag"]
        if meta.get("last_modified"):
            headers["If-Modified-Since"] = meta["last_modified"]
        tentativa = 0
        while True:
            self._esperar_ritmo()
            self.feitas += 1
            self.ultima = self.relogio()
            req = urllib.request.Request(url, headers=headers)
            try:
                with self.opener.open(req, timeout=30) as resp:
                    corpo = decodificar(resp.read(), resp.headers)
                    status, hdrs = resp.status, resp.headers
            except urllib.error.HTTPError as e:
                status, hdrs = e.code, e.headers
                corpo = decodificar(e.read(), e.headers) if e.fp else ""
            except (urllib.error.URLError, TimeoutError, OSError):
                status, hdrs, corpo = 0, {}, ""
            if status == 429 or (status in (403, 503) and
                                 re.search(r"<title>[^<]*Verify", corpo)):
                espera = self._retry_after(hdrs)
                self.gravar_cooldown(espera, f"HTTP {status} em {url}")
                raise BloqueioFonte(
                    f"fonte respondeu {status}; cooldown de {int(espera)}s "
                    "gravado, rodada encerrada sem insistir")
            if status == 304 and corpo_f.exists():
                return 200, corpo_f.read_text(errors="replace")
            if status == 200 and re.search(r"<title>[^<]*Verify", corpo):
                self.gravar_cooldown(24 * 3600, f"bot check em {url}")
                raise BloqueioFonte("bot check (Verify); cooldown 24h")
            if status == 200:
                corpo_f.write_text(corpo)
                meta_f.write_text(json.dumps(
                    {"status": 200, "url": url, "em": agora(),
                     "em_epoch": self.relogio(),
                     "etag": hdrs.get("ETag") if hdrs else None,
                     "last_modified": hdrs.get("Last-Modified") if hdrs else None},
                    ensure_ascii=False))
                return 200, corpo
            if status == 404:
                meta_f.write_text(json.dumps(
                    {"status": 404, "url": url, "em": agora(),
                     "em_epoch": self.relogio()}, ensure_ascii=False))
                return 404, ""
            # 5xx / rede: backoff curto, poucas tentativas
            tentativa += 1
            if tentativa > 3:
                return status or 0, ""
            self.dormir([30, 120, 600][tentativa - 1])


# ---------------------------------------------------------------- parsing
def limpar(txt):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", txt))).strip()


def extrair_specs(pagina):
    """Pares rotulo->valor de tabelas/listas de especificacao (generico)."""
    specs = {}
    for rot, val in re.findall(
            r"<t[hd][^>]*>(.*?)</t[hd]>\s*<td[^>]*>(.*?)</td>",
            pagina, re.S | re.I):
        r, v = limpar(rot), limpar(val)
        if r and v and len(r) < 60:
            specs.setdefault(r, v)
    for rot, val in re.findall(r"<dt[^>]*>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>",
                               pagina, re.S | re.I):
        r, v = limpar(rot), limpar(val)
        if r and v and len(r) < 60:
            specs.setdefault(r, v)
    return specs


def num(txt, padrao=None):
    if not txt:
        return padrao
    m = re.search(r"[\d]+(?:[.,]\d+)?", str(txt).replace(".", "", 0)
                  if False else str(txt))
    return float(m.group(0).replace(",", ".")) if m else padrao


MAPA = {  # rotulo na fonte (minusculo, sem acento) -> campo dos detalhes
    "dimensoes": "dimensoes", "peso": "peso", "sim card": "sim",
    "tela": "tipo", "resolucao": "resolucao", "densidade": "densidade",
    "camera": "cameraResolucao", "video": "video", "wi-fi": "wifi",
    "wifi": "wifi", "bluetooth": "bluetooth", "usb": "usb", "gps": "gps",
    "bateria": "bateriaTipo", "sistema operacional": "so",
    "lancamento": "release", "preco": "price", "processador": "processador",
    "chipset": "chipset", "gpu": "gpu", "memoria interna": "memoria",
    "memoria ram": "ram",
}


def sem_acento(s):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD", s)
                   if not unicodedata.combining(c)).lower().strip()


def extrair_colunas(pagina):
    """Specs da fonte: duas listas paralelas rotulos x valores.

    A pagina nao usa tabela/dl: #controles_titles traz secoes (h3) e
    rotulos (li); a primeira .phone_column traz os valores na mesma
    ordem, com <i class="ok|wrong"> para booleanos. Era isso que o
    parser antigo (so th/td e dt/dd) nao via: os 22 novos de
    2026-12-15 entraram com specs vazias.
    Retorna [(secao, rotulo, valor_texto, ok_bool_ou_None)].
    """
    ini = pagina.find('id="controles_titles"')
    meio = pagina.find('id="phone_columns"')
    if ini < 0 or meio < 0 or meio <= ini:
        return []
    rotulos = []  # (secao, rotulo)
    secao = ""
    for tag, corpo in re.findall(
            r"<(h3|li)[^>]*>(.*?)</\1>", pagina[ini:meio], re.S | re.I):
        texto = limpar(corpo)
        if tag.lower() == "h3":
            secao = sem_acento(texto)
        elif texto:
            rotulos.append((secao, texto))
    resto = pagina[meio:]
    partes = re.split(r'<div class="phone_column">', resto)
    if len(partes) < 2:
        return []
    valores = []
    for li in re.findall(r"<li[^>]*>(.*?)</li>", partes[1], re.S | re.I):
        ok = None
        if re.search(r'class="ok"', li):
            ok = True
        elif re.search(r'class="wrong"', li):
            ok = False
        valores.append((limpar(li), ok))
    return [(sec, rot, val, ok)
            for (sec, rot), (val, ok) in zip(rotulos, valores)]


# (secao, rotulo sem acento) -> (campo, tipo) no schema ja servido pela API
MAPA_COLUNAS = {
    ("", "sistema operacional"): ("so", "txt"),
    ("", "disponibilidade"): ("release", "txt"),
    ("", "dimensoes"): ("dimensoes", "txt"),
    ("", "peso"): ("peso", "txt"),
    ("", "resistencia a agua"): ("resistencia", "txt"),
    ("rede", "sim card"): ("sim", "txt"),
    ("rede", "5g"): ("g5", "bool"),
    ("rede", "velocidade maxima de download"): ("redeDown", "int"),
    ("rede", "velocidade maxima de upload"): ("redeUp", "int"),
    ("dados tecnicos", "processador"): ("processador", "txt"),
    ("dados tecnicos", "chipset"): ("chipset", "txt"),
    ("dados tecnicos", "gpu"): ("gpu", "txt"),
    ("dados tecnicos", "ram"): ("ram", "int"),
    ("dados tecnicos", "memoria max"): ("memoria", "int"),
    ("dados tecnicos", "memoria expansivel"): ("expansivel", "booltxt"),
    ("tela", "polegadas"): ("polegadas", "float"),
    ("tela", "resolucao"): ("resolucao", "txt"),
    ("tela", "densidade de pixels"): ("densidade", "int"),
    ("tela", "tipo"): ("tipo", "txt"),
    ("tela", "fps"): ("fps", "txt"),
    ("tela", "protecao"): ("protecao", "txt"),
    ("camera", "megapixel"): ("mp", "float"),
    ("camera", "resolucao"): ("cameraResolucao", "txt"),
    ("camera", "tamanho do sensor"): ("sensor", "txt"),
    ("camera", "aperture size"): ("abertura", "txt"),
    ("camera", "estabilizacao"): ("estabilizacao", "txt"),
    ("camera", "flash"): ("flash", "bool"),
    ("camera", "camera frontal"): ("frontal", "txt"),
    ("video", "resolucao da gravacao"): ("video", "txt"),
    ("video", "fps da gravacao"): ("fpsVideo", "int"),
    ("video", "video camera frontal"): ("videoFrontal", "txt"),
    ("conectividade", "wi-fi"): ("wifi", "txt"),
    ("conectividade", "bluetooth"): ("bluetooth", "txt"),
    ("conectividade", "usb"): ("usb", "txt"),
    ("conectividade", "nfc"): ("nfc", "bool"),
    ("conectividade", "gps"): ("gps", "txt"),
    ("bateria", "tipo"): ("bateriaTipo", "txt"),
    ("bateria", "ampere"): ("bateriaMah", "int"),
}
MAPA_NOTAS = {"hardware": "hardware", "- tela": "tela",
              "- camera": "camera", "- desempenho": "desempenho"}


def specs_vazias(det):
    """True se o detalhe nao tem nenhuma spec (placeholder)."""
    if not isinstance(det, dict):
        return True
    core = [k for k in det if k not in (
        "scores", "sensores", "so", "release", "price", "image", "url",
        "brand", "name")]
    return not core and not det.get("so")


def parse_ficha(nid, url, pagina):
    titulo = limpar((re.search(r"<title>(.*?)</title>", pagina, re.S) or
                     [None, ""])[1])
    og = re.search(r'property="og:image"\s+content="([^"]+)"', pagina)
    det = {"scores": {}, "sensores": [], "so": "", "release": "",
           "price": None,
           "image": html.unescape(og.group(1)) if og else "", "url": url}
    colunas = extrair_colunas(pagina)
    for secao, rotulo, valor, ok in colunas:
        chave = sem_acento(rotulo)
        if secao == "notas" and chave in MAPA_NOTAS:
            nota = num(valor)
            if nota:
                det["scores"][MAPA_NOTAS[chave]] = nota
            continue
        if secao == "sensores":
            if ok:
                det["sensores"].append(
                    "Sensor de proximidade" if chave == "proximidade"
                    else rotulo)
            continue
        destino = MAPA_COLUNAS.get((secao, chave))
        if not destino:
            continue
        campo, tipo = destino
        if tipo == "bool":
            det[campo] = bool(ok)
        elif tipo == "booltxt":
            det[campo] = bool(ok or valor)
        elif tipo == "int":
            v = num(valor)
            if v is not None:
                det[campo] = int(v)
        elif tipo == "float":
            v = num(valor)
            if v is not None:
                det[campo] = int(v) if float(v).is_integer() and campo == "mp" else v
        elif valor:
            det[campo] = valor
    if not colunas:  # fallback generico antigo (tabela/dl)
        for rot, val in extrair_specs(pagina).items():
            campo = MAPA.get(sem_acento(rot))
            if campo and campo not in det:
                det[campo] = val
    slug = url.rstrip("/").split("/")[-1].replace(".html", "")
    partes = slug.split("-")
    det["brand"] = partes[0] if partes else ""
    det["name"] = " ".join(partes[1:]) if len(partes) > 1 else titulo
    return det


_SO_RE = re.compile(
    r"\b(Android|iPadOS|iOS|HarmonyOS|Windows Phone|Windows Mobile|"
    r"BlackBerry OS|Kai ?OS|Firefox OS|Tizen|Bada|Symbian|webOS|Maemo|MeeGo)"
    r"\s*(\d+(?:\.\d+)*)?", re.I)
_SO_CANON = {"android": "Android", "ipados": "iPadOS", "ios": "iOS",
             "harmonyos": "HarmonyOS", "windows phone": "Windows Phone",
             "windows mobile": "Windows Mobile",
             "blackberry os": "BlackBerry OS", "kai os": "KaiOS",
             "kaios": "KaiOS", "firefox os": "Firefox OS", "tizen": "Tizen",
             "bada": "Bada", "symbian": "Symbian", "webos": "webOS",
             "maemo": "Maemo", "meego": "MeeGo"}


def so_curto_resumo(so):
    """SO curto do resumo: sistema + versao (HarmonyOS/Windows/Symbian
    tambem, nao so Android/iOS; Android sem versao nao fica vazio)."""
    so = (so or "").strip()
    m = _SO_RE.search(so)
    if m:
        nome = _SO_CANON.get(re.sub(r"\s+", " ", m.group(1).lower()),
                             m.group(1))
        return f"{nome} {m.group(2)}" if m.group(2) else nome
    return so[:40].strip()


def ram_gb_resumo(ram):
    """RAM do detalhe em GB: <=24 ja e GB; >24 e MB de feature phone
    antigo (32/64/512/768...) e converte dividindo por 1024."""
    v = num(ram, 0) or 0
    if v <= 0:
        return 0
    gb = round(v / 1024 if v > 24 else float(v), 3)
    return int(gb) if float(gb).is_integer() else gb


def cpu_ghz_resumo(processador):
    """Maior clock do processador em GHz (aceita Ghz, virgula e MHz)."""
    texto = str(processador or "")
    vals = [float(x.replace(",", "."))
            for x in re.findall(r"([\d]+(?:[.,]\d+)?)\s*[Gg][Hh]z", texto)]
    vals += [float(x) / 1000
             for x in re.findall(r"([\d]+(?:[.,]\d+)?)\s*MHz", texto)]
    vals = [v for v in vals if 0 < v <= 10]
    if not vals:
        return 0
    ghz = round(max(vals), 3)
    return int(ghz) if float(ghz).is_integer() else ghz


def linha_catalogo(nid, det):
    nota = (det.get("scores") or {}).get("hardware", 0) or 0
    mp = det.get("mp")
    return [str(nid), det.get("brand", ""), det.get("name", ""),
            so_curto_resumo(det.get("so")),
            mp if isinstance(mp, (int, float)) else (num(mp, 0) or 0),
            ram_gb_resumo(det.get("ram")),
            cpu_ghz_resumo(det.get("processador")),
            num(det.get("polegadas"), 0) or 0,
            str(det.get("resolucao", "")).replace(" x ", "x")
            .replace(" pixel", "").replace(" pixels", ""),
            nota, det.get("url", "")]


# ---------------------------------------------------------------- arquivos
def ler_js(base, nome, var):
    txt = (Path(base) / nome).read_text()
    ini = txt.index("=") + 1
    return json.loads(txt[ini:].strip().rstrip(";"))


def escrever_js(base, nome, var, dados, cabecalho):
    corpo = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    (Path(base) / nome).write_text(
        f"/* {nome} — {cabecalho}\n * Atualizado em {agora()} por "
        f"ficha_scraper_pc3.py (PC3).\n */\nwindow.{var} = {corpo};\n")


def publicar_kv(base):
    token = os.environ.get("FICHA_CF_TOKEN")
    conta = os.environ.get("FICHA_CF_ACCOUNT")
    ns = os.environ.get("FICHA_KV_NAMESPACE")
    if not (token and conta and ns):
        raise SystemExit("publicar exige FICHA_CF_TOKEN/ACCOUNT/KV_NAMESPACE "
                         "no ambiente do PC3 (nunca no script)")
    manifesto = {"fonte": FONTE, "coletado_em": agora(), "arquivos": {}}
    for nome in ARQUIVOS:
        dados = (Path(base) / nome).read_bytes()
        manifesto["arquivos"][nome] = {
            "bytes": len(dados), "sha256": hashlib.sha256(dados).hexdigest()}
        _kv_put(conta, ns, token, f"catalogo:{nome}", dados)
    _kv_put(conta, ns, token, "meta:ficha-catalogo-manifesto",
            json.dumps(manifesto, ensure_ascii=False).encode())
    return manifesto


def _kv_put(conta, ns, token, chave, dados):
    url = (f"https://api.cloudflare.com/client/v4/accounts/{conta}"
           f"/storage/kv/namespaces/{ns}/values/{urllib.parse.quote(chave)}")
    req = urllib.request.Request(url, data=dados, method="PUT", headers={
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/octet-stream"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status not in (200, 201):
            raise SystemExit(f"KV PUT {chave} -> {resp.status}")


def preencher_vazias(coletor, catalogo, detalhes, relatorio):
    """Re-busca na fonte as fichas do catalogo com specs vazias."""
    linhas = {int(r[0]): i for i, r in enumerate(catalogo)}
    for nid in sorted(linhas):
        if not specs_vazias(detalhes.get(f"n{nid}")):
            continue
        url = (detalhes.get(f"n{nid}") or {}).get("url") or \
            catalogo[linhas[nid]][10]
        status, pagina = coletor.buscar(url, f"n{nid}", forcar=True)
        if status != 200 or f"n{nid}" not in pagina:
            relatorio["vazias_ignoradas"].append(nid)
            continue
        det = parse_ficha(nid, url, pagina)
        if specs_vazias(det):
            coletor.marcar_revalidar(f"n{nid}")
            relatorio["vazias_ignoradas"].append(nid)
            continue
        antigo = detalhes.get(f"n{nid}") or {}
        det["brand"] = antigo.get("brand") or det["brand"]
        det["name"] = antigo.get("name") or det["name"]
        if antigo.get("price") is not None:
            det["price"] = antigo["price"]
        detalhes[f"n{nid}"] = det
        catalogo[linhas[nid]] = linha_catalogo(nid, det)
        relatorio["preenchidas"].append(nid)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-dir", required=True)
    ap.add_argument("--min-intervalo", type=float, default=5.0)
    ap.add_argument("--max-req", type=int, default=120)
    ap.add_argument("--max-nid-probe", type=int, default=400)
    ap.add_argument("--publicar", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--preencher-vazias", action="store_true",
                    help="re-busca na fonte (forcando, sem cache) as fichas "
                         "ja no catalogo com specs vazias e preenche")
    args = ap.parse_args()
    base = Path(args.base_dir)
    catalogo = ler_js(base, "fichas-catalogo.js", "FICHAS_CATALOGO")
    detalhes = ler_js(base, "fichas-detalhes.js", "FICHAS_DETALHES")
    conhecidos = {int(r[0]) for r in catalogo}
    nid_max = max(conhecidos)
    coletor = Coletor(base, args.min_intervalo, args.max_req)
    relatorio = {"inicio": agora(), "nid_max_antes": nid_max, "novos": [],
                 "preenchidas": [], "vazias_ignoradas": [],
                 "404": 0, "requisicoes": 0, "bloqueio": None}
    try:
        preencher_vazias(coletor, catalogo, detalhes, relatorio)
        if not args.preencher_vazias:
            # 1) listagem de lancamentos: descobre URLs reais dos novos
            status, pagina = coletor.buscar(LISTAGEM, "listagem")
            urls = {}
            if status == 200:
                for href in re.findall(r'href="([^"]*fichas-tecnicas/n(\d+)/[^"]+)"',
                                       pagina):
                    urls[int(href[1])] = urllib.parse.urljoin(FONTE, href[0])
            candidatos = sorted(n for n in urls if n not in conhecidos)
            # 2) sonda incremental acima do maximo; para apos 25x 404 seguidos
            #    (o teto de requisicoes da rodada limita antes disso)
            candidatos += list(range(nid_max + 1,
                                     nid_max + 1 + args.max_nid_probe))
            seguidos_404 = 0
            for nid in sorted(set(candidatos)):
                if nid in conhecidos or seguidos_404 >= 25:
                    continue
                url = urls.get(nid, f"{FONTE}/celulares/fichas-tecnicas/n{nid}.html")
                status, pagina = coletor.buscar(url, f"n{nid}")
                if status == 404:
                    relatorio["404"] += 1
                    seguidos_404 += 1
                    continue
                seguidos_404 = 0
                if status != 200 or f"n{nid}" not in pagina:
                    continue
                det = parse_ficha(nid, url, pagina)
                if specs_vazias(det):
                    # placeholder nao entra no catalogo; revalida na
                    # proxima rodada em vez de publicar ficha vazia
                    coletor.marcar_revalidar(f"n{nid}")
                    relatorio["vazias_ignoradas"].append(nid)
                    continue
                detalhes[f"n{nid}"] = det
                catalogo.append(linha_catalogo(nid, det))
                relatorio["novos"].append(nid)
    except BloqueioFonte as e:
        relatorio["bloqueio"] = str(e)
    relatorio["requisicoes"] = coletor.feitas
    relatorio["total_depois"] = len(catalogo)
    if (relatorio["novos"] or relatorio["preenchidas"]) and not args.dry_run:
        escrever_js(base, "fichas-catalogo.js", "FICHAS_CATALOGO", catalogo,
                    f"catalogo consolidado; total {len(catalogo)}")
        escrever_js(base, "fichas-detalhes.js", "FICHAS_DETALHES", detalhes,
                    f"especificacoes completas; total {len(detalhes)}")
        if args.publicar:
            relatorio["manifesto"] = publicar_kv(base)
    (base / "ultima-rodada.json").write_text(
        json.dumps(relatorio, ensure_ascii=False, indent=1))
    print(json.dumps(relatorio, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
