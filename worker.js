// FichaTecnica Pro API - PREVIEW frente S (catalogo via KV, sem deployment de producao)
// Base: codigo da versao servindo v4 (73cb1c97) baixado via API em 2026-12-15.
// Mudancas preview: le catalogo/detalhes/imagens do KV (binding FICHAS_KV) com
// fallback hardcoded atual (SAMPLE_MODELS/BRANDS_LIST); foto nao chama R2
// (bucket banido 403/10003) e responde JSON; sem chave obrigatoria e chave
// nao verificada nao eleva limites; paginacao com teto; rate limit leve por IP.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key, x-company-id",
  "Access-Control-Max-Age": "86400",
  "Access-Control-Expose-Headers": "X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-Edge-Cache, Cache-Control"
};
var SAMPLE_MODELS = {
  "10320": {
    id: "samsung-galaxy-s26-ultra",
    brand: "Samsung",
    name: "Galaxy S26 Ultra",
    line: "Galaxy S",
    nid: "10320",
    price: 6749,
    release: "2026/1",
    scores: { hardware: 9.2, tela: 9.1, camera: 8.7, desempenho: 9.3 },
    specs: {
      so: "Android 16 \xB7 One UI 8.5",
      sim: "Dual SIM",
      g5: true,
      nfc: true,
      dimensoes: "163.6 x 78.1 x 7.9 mm",
      peso: "214 g",
      resistencia: "IP68",
      processador: "Snapdragon 8 Elite Gen 5 for Galaxy",
      cpu: "2x 4.74 GHz + 6x 3.62 GHz",
      gpu: "Adreno 840",
      ram: 16,
      memoria: 256,
      expansivel: false,
      tela: { polegadas: 6.9, resolucao: "3120 x 1440", densidade: 500, tipo: "Dynamic AMOLED 2X", fps: "120 Hz" },
      camera: { mp: 200, resolucao: "16330 x 12247", sensor: '1/1.3"', abertura: "F 1.4", estabilizacao: "\xD3ptica OIS", flash: true, frontal: "12 MP F 2.2" },
      video: "8K UHD",
      fpsVideo: 30,
      videoFrontal: "4K (2160p), 60fps",
      wifi: "Wi-Fi 7",
      bluetooth: "6.0 com A2DP/LE",
      usb: "Type-C 3.2",
      gps: "A-GPS/GLONASS/BeiDou/Galileo/QZSS",
      sensores: ["Aceler\xF4metro", "Girosc\xF3pio", "B\xFAssola", "Impress\xE3o digital", "Sensor de proximidade", "Bar\xF4metro"],
      bateria: { tipo: "Li-Po", mah: 5e3 }
    },
    desc: "Super flagship Samsung para 2026 com Snapdragon 8 Elite Gen 5, 16 GB RAM e c\xE2mera de 200 MP aprimorada."
  },
  "9712": {
    id: "apple-iphone-18-pro-max",
    brand: "Apple",
    name: "iPhone 18 Pro Max",
    line: "iPhone",
    nid: "9712",
    price: 10291,
    release: "2026/3",
    scores: { hardware: 8.5, tela: 9.2, camera: 9.4, desempenho: 9.6 },
    specs: {
      so: "iOS 27",
      sim: "Nano + eSIM",
      g5: true,
      nfc: true,
      dimensoes: "163.4 x 78 x 8.75 mm",
      peso: "249 g",
      resistencia: "IP68",
      processador: "Apple A20 Pro",
      cpu: "2x Desempenho + 4x Efici\xEAncia",
      gpu: "Apple GPU (7-core)",
      ram: 12,
      memoria: 256,
      expansivel: false,
      tela: { polegadas: 6.9, resolucao: "2868 x 1320", densidade: 460, tipo: "Super Retina XDR OLED", fps: "120 Hz" },
      camera: { mp: 48, resolucao: "8000 x 6000", sensor: '1/1.28"', abertura: "F 1.48-4.0", estabilizacao: "\xD3ptica Sensor-shift", flash: true, frontal: "18 MP F 1.9" },
      video: "4K (2160p)",
      fpsVideo: 120,
      videoFrontal: "4K (2160p), 60fps",
      wifi: "Wi-Fi 7",
      bluetooth: "6.0 com A2DP/LE",
      usb: "Type-C 3.2 Gen2",
      gps: "A-GPS/GLONASS/BeiDou/Galileo/QZSS/NavIC",
      sensores: ["Face ID", "Aceler\xF4metro", "Girosc\xF3pio", "B\xFAssola", "Bar\xF4metro", "Sensor de proximidade"],
      bateria: { tipo: "Li-Ion", mah: 5391 }
    },
    desc: "Topo de linha da Apple para 2026 com processador Apple A20 Pro de 2nm, 12 GB RAM e tela Super Retina XDR OLED."
  }
};
var BRANDS_LIST = [
  "Apple",
  "Samsung",
  "Xiaomi",
  "Motorola",
  "realme",
  "Google",
  "Honor",
  "Oppo",
  "vivo",
  "OnePlus",
  "Asus",
  "Sony",
  "Huawei",
  "Nokia",
  "Poco",
  "Redmi",
  "Infinix",
  "Tecno",
  "TCL",
  "ZTE",
  "Nubia",
  "Blackview",
  "Ulefone",
  "Doogee",
  "LG"
];

const KV_KEYS = {
  catalogo: "catalogo:fichas-catalogo.js",
  detalhes: "catalogo:fichas-detalhes.js",
  imagens: "catalogo:fichas-imagens.js",
  manifesto: "meta:ficha-catalogo-manifesto"
};
const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 20;
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = { catalogo: null, detalhes: null, imagens: null, manifesto: null, at: 0 };
const ipHits = new Map();

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extraHeaders }
  });
}

function parseJsAssignment(text) {
  const i1 = text.indexOf("[");
  const i2 = text.indexOf("{");
  let i = -1;
  if (i1 >= 0 && i2 >= 0) i = Math.min(i1, i2);
  else i = Math.max(i1, i2);
  if (i < 0) throw new Error("formato KV inesperado");
  let s = text.slice(i).trim();
  if (s.endsWith(";")) s = s.slice(0, -1);
  return JSON.parse(s);
}

async function kvText(env, key) {
  if (!env.FICHAS_KV) return null;
  try { return await env.FICHAS_KV.get(key); } catch (e) { return null; }
}

async function loadCatalogo(env) {
  if (cache.catalogo && Date.now() - cache.at < CACHE_TTL_MS) return cache.catalogo;
  const text = await kvText(env, KV_KEYS.catalogo);
  if (!text) return null;
  try {
    const rows = parseJsAssignment(text);
    if (!Array.isArray(rows) || !rows.length) return null;
    cache.catalogo = rows; cache.at = Date.now();
    return rows;
  } catch (e) { return null; }
}

async function loadDetalhes(env) {
  if (cache.detalhes && Date.now() - cache.at < CACHE_TTL_MS) return cache.detalhes;
  const text = await kvText(env, KV_KEYS.detalhes);
  if (!text) return null;
  try {
    const obj = parseJsAssignment(text);
    cache.detalhes = obj; cache.at = Date.now();
    return obj;
  } catch (e) { return null; }
}

async function loadImagens(env) {
  if (cache.imagens && Date.now() - cache.at < CACHE_TTL_MS) return cache.imagens;
  const text = await kvText(env, KV_KEYS.imagens);
  if (!text) return null;
  try {
    const obj = parseJsAssignment(text);
    cache.imagens = obj; cache.at = Date.now();
    return obj;
  } catch (e) { return null; }
}

async function loadManifesto(env) {
  if (cache.manifesto && Date.now() - cache.at < CACHE_TTL_MS) return cache.manifesto;
  const text = await kvText(env, KV_KEYS.manifesto);
  if (!text) return null;
  try {
    const obj = JSON.parse(text);
    cache.manifesto = obj; cache.at = Date.now();
    return obj;
  } catch (e) { return null; }
}

function slugify(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}


// __fichaHealth7729BuscaXiaomi20261215
function normalizeSearch(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
function matchesSearch(parts, query) {
  const hayTokens = normalizeSearch(parts.join(" ")).split(" ").filter(Boolean);
  const haystack = hayTokens.join(" ");
  const tokens = normalizeSearch(query).split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => /^\d+$/.test(token)
    ? hayTokens.some((h) => new RegExp("^" + token + "[a-z]*$").test(h))
    : haystack.includes(token));
}

// Ranking da busca: modelo exato (marca+nome == q, ou nome == q) primeiro,
// depois quem comeca com a frase, depois quem contem a frase; ordem do
// catalogo desempata. Sem isso "Xiaomi 15" achava 6 mas o exato vinha por
// ultimo, fora de listas curtas (limit pequeno na tela).
function searchRank(brand, name, query) {
  const hay = normalizeSearch(brand + " " + name);
  const nome = normalizeSearch(name);
  if (hay === query || nome === query) return 0;
  if (hay.startsWith(query + " ") || nome.startsWith(query + " ")) return 1;
  if (hay.includes(query)) return 2;
  return 3;
}
function sortSearch(list, query, getBrand, getName) {
  return list
    .map((item, i) => ({ item, i, rank: searchRank(getBrand(item), getName(item), query) }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.item);
}


// __fichaCpuGhzResumo20261215
// cpuGhz = maior clock do processador (GHz), ja corrigido no catalogo KV
// em r[6]; 0 quando o detalhe nao traz clock. Fallback hardcoded parseia
// specs.cpu ("2x 4.74 GHz + 6x 3.62 GHz" -> 4.74; aceita MHz e virgula).
function cpuGhzResumo(v) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
function cpuGhzDeTexto(texto) {
  let maior = 0;
  for (const m of String(texto || "").matchAll(/(\d+(?:[.,]\d+)?)\s*(GHz|MHz)/gi)) {
    let v = parseFloat(m[1].replace(",", "."));
    if (/mhz/i.test(m[2])) v /= 1000;
    if (v > maior) maior = v;
  }
  return cpuGhzResumo(maior);
}
function rowToSummary(r) {
  return {
    nid: String(r[0]), brand: r[1], name: r[2], so: r[3] || "N/D",
    cameraMp: r[4] || 0, ramGb: r[5] || 0, cpuGhz: cpuGhzResumo(r[6]), telaPolegadas: r[7] || 0,
    resolucao: r[8] || "", notaGeral: r[9] || 0, id: slugify(r[1] + " " + r[2])
  };
}

const RATE_LIMIT_MAX = 60;
function rateLimitInfo(request) {
  const ip = request.headers.get("cf-connecting-ip") || "sem-ip";
  const now = Date.now();
  const windowMs = 60 * 1000;
  let hits = (ipHits.get(ip) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 5000) ipHits.clear();
  return {
    limited: hits.length > RATE_LIMIT_MAX,
    remaining: Math.max(0, RATE_LIMIT_MAX - hits.length),
    resetAt: (hits[0] || now) + windowMs
  };
}

function parsePagination(url) {
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");
  let limit = DEFAULT_LIMIT, offset = 0;
  if (rawLimit !== null) {
    if (!/^\d+$/.test(rawLimit)) return { error: "limit invalido" };
    limit = parseInt(rawLimit, 10);
    if (limit < 1 || limit > MAX_LIMIT) return { error: "limit acima do teto", maxLimit: MAX_LIMIT };
  }
  if (rawOffset !== null) {
    if (!/^\d+$/.test(rawOffset)) return { error: "offset invalido" };
    offset = parseInt(rawOffset, 10);
    if (offset > 20000) return { error: "offset acima do teto", maxOffset: 20000 };
  }
  if (url.searchParams.get("dump") !== null || url.searchParams.get("all") !== null) {
    return { error: "dump completo nao permitido; use paginacao", maxLimit: MAX_LIMIT };
  }
  return { limit, offset };
}


// __fichaPrecoQualidade20261215
// Preco do catalogo e referencia, nao verdade: null/invalido/outlier nao
// expoe `price` (site nao mostra), e precoInfo traz fonte/data/qualidade.
let precoStatsCache = null;
function precoValido(v) { return typeof v === "number" && Number.isFinite(v) && v > 0; }
function precoStats(detalhes) {
  if (precoStatsCache) return precoStatsCache;
  if (!detalhes || typeof detalhes !== "object") return null;
  const valores = [];
  let semPreco = 0;
  for (const det of Object.values(detalhes)) {
    if (det && precoValido(det.price)) valores.push(det.price); else semPreco++;
  }
  if (!valores.length) return null;
  valores.sort((a, b) => a - b);
  const q = (p) => valores[Math.min(valores.length - 1, Math.floor(p * valores.length))];
  const q1 = q(0.25), mediana = q(0.5), q3 = q(0.75);
  const limiteOutlier = Math.round(q3 + 3 * (q3 - q1));
  const outliers = valores.filter((v) => v > limiteOutlier).length;
  precoStatsCache = { comPreco: valores.length, semPreco, outliers, mediana, q1, q3, limiteOutlier, moeda: "BRL" };
  return precoStatsCache;
}
function precoInfoDe(raw, ctx) {
  const stats = ctx && ctx.stats;
  const valido = precoValido(raw);
  const outlier = valido && !!stats && raw > stats.limiteOutlier;
  return {
    exibir: valido && !outlier,
    qualidade: !valido ? "ausente" : outlier ? "outlier" : "ok",
    valorReferencia: valido ? raw : null,
    moeda: "BRL",
    fonte: (ctx && ctx.fonte) || "catalogo-ficha-tecnica",
    coletadoEm: (ctx && ctx.coletadoEm) || null,
    limiteOutlier: stats ? stats.limiteOutlier : null
  };
}
function detPublico(det, ctx) {
  if (!det || typeof det !== "object") return det;
  const copia = { ...det };
  delete copia.url;
  delete copia.image;
  copia.precoInfo = precoInfoDe(copia.price, ctx || {});
  if (!copia.precoInfo.exibir) delete copia.price;
  return copia;
}

async function findDevice(env, idOrNid) {
  const rows = await loadCatalogo(env);
  if (rows) {
    const wanted = String(idOrNid).trim().toLowerCase();
    let row = rows.find((r) => String(r[0]) === wanted);
    if (!row) row = rows.find((r) => slugify(r[1] + " " + r[2]) === wanted || slugify(r[2]) === wanted);
    if (row) {
      const nid = String(row[0]);
      const detalhes = await loadDetalhes(env);
      const imagens = await loadImagens(env);
      const manifesto = await loadManifesto(env);
      const det = detalhes ? (detalhes["n" + nid] || null) : null;
      return {
        fonte: "kv",
        data: {
          nid, id: slugify(row[1] + " " + row[2]), brand: row[1], name: row[2],
          so: row[3] || "", cameraMp: row[4] || 0, ramGb: row[5] || 0, cpuGhz: cpuGhzResumo(row[6]),
          telaPolegadas: row[7] || 0, resolucao: row[8] || "", notaGeral: row[9] || 0,
          imagePath: imagens ? (imagens[nid] || null) : null,
          detalhes: detPublico(det, { fonte: "catalogo-kv", coletadoEm: manifesto?.coletado_em ?? null, stats: precoStats(detalhes) })
        }
      };
    }
    return null;
  }
  const found = Object.values(SAMPLE_MODELS).find((m) => m.id === idOrNid || m.nid === idOrNid);
  if (!found) return null;
  const copia = { ...found, cpuGhz: cpuGhzDeTexto(found.specs?.cpu), precoInfo: precoInfoDe(found.price, { fonte: "fallback", coletadoEm: null, stats: null }) };
  if (!copia.precoInfo.exibir) delete copia.price;
  return { fonte: "fallback", data: copia };
}

async function handleFetch(request, env, ctx, rl) {
    try {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
      if (request.method !== "GET") return jsonResponse({ ok: false, code: "METHOD_NOT_ALLOWED", message: "Somente GET." }, 405, { "Allow": "GET, OPTIONS" });
      if (rl.limited) {
        return jsonResponse({ ok: false, code: "RATE_LIMITED", message: "Muitas requisicoes; tente em instantes." }, 429,
          { "Retry-After": String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))) });
      }
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, "") || "/";
      // Nenhuma chave e obrigatoria e nao ha validacao de chave nesta API:
      // Authorization/x-api-key enviados (validos ou inventados) sao ignorados
      // e tratados exatamente como sem chave (plano publico, mesma cota/cache).
      // keyPresent so pode virar true com validacao real no servidor.
      const keyPresent = false;

      if (path === "/" || path === "/health") {
        const [manifesto, rows, detalhes] = await Promise.all([loadManifesto(env), loadCatalogo(env), loadDetalhes(env)]);
        const fonte = rows || manifesto ? "kv" : "fallback";
        const totalModelsCataloged = rows ? rows.length : (manifesto?.catalogo?.aparelhos ?? 7707);
        const totalBrands = rows
          ? new Set(rows.map((r) => r[1]).filter(Boolean)).size
          : (manifesto?.catalogo?.marcas ?? 119);
        return jsonResponse({
          ok: true,
          service: "FichaTecnica Pro - Cloudflare Edge API Gateway",
          status: "operational",
          preview: false,
          fonte,
          version: env.API_VERSION || "1.0.0",
          totalModelsCataloged,
          totalBrands,
          catalogoColetadoEm: manifesto?.coletado_em ?? null,
          precoQualidade: detalhes ? { ...precoStats(detalhes), fonte: "catalogo-kv", coletadoEm: manifesto?.coletado_em ?? null, regra: "price oculto quando ausente/invalido/outlier (Q3+3*IQR); ver precoInfo no detalhe" } : null,
          edgeLocation: request.cf ? request.cf.colo : "global"
        }, 200, { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=60", "X-Data-Source": fonte });
      }

      if (path === "/api/ficha-foto") {
        const nid = (url.searchParams.get("nid") || "").replace(/\D/g, "");
        if (!nid) return jsonResponse({ ok: false, code: "NID_REQUIRED", message: "Parametro nid e obrigatorio." }, 400);
        // R2 banido (403/10003): nao chamar o bucket; responder JSON via KV.
        const imagens = await loadImagens(env);
        if (!imagens) {
          return jsonResponse({ ok: false, code: "PHOTO_UNAVAILABLE", nid, message: "Foto indisponivel no preview (R2 fora, KV sem imagens)." }, 503);
        }
        const imagePath = imagens[nid] || null;
        if (!imagePath) {
          return jsonResponse({ ok: false, code: "PHOTO_NOT_FOUND", nid, fonte: "kv", message: "Sem foto mapeada para este nid." }, 404);
        }
        return jsonResponse({ ok: true, nid, imagePath, fonte: "kv-imagens", r2: "unavailable" }, 200, { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400", "X-Data-Source": "kv" });
      }

      if (path === "/api/fichas/marcas") {
        const rows = await loadCatalogo(env);
        if (rows) {
          const brands = [...new Set(rows.map((r) => r[1]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
          return jsonResponse({ ok: true, fonte: "kv", total: brands.length, data: brands }, 200,
            { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400", "X-Data-Source": "kv" });
        }
        return jsonResponse({ ok: true, fonte: "fallback", total: BRANDS_LIST.length, data: BRANDS_LIST }, 200,
          { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=60", "X-Data-Source": "fallback" });
      }

      if (path === "/api/fichas/busca") {
        const page = parsePagination(url);
        if (page.error) return jsonResponse({ ok: false, code: "PAGINATION_LIMIT", message: page.error, maxLimit: MAX_LIMIT }, 400);
        const query = normalizeSearch(url.searchParams.get("q") || "");
        const marca = normalizeSearch(url.searchParams.get("marca") || "");
        const apenas5g = url.searchParams.get("apenas5g") === "true";
        const rows = await loadCatalogo(env);
        if (rows) {
          let filtered = rows;
          if (query) filtered = sortSearch(filtered.filter((r) => matchesSearch([r[1], r[2], r[0]], query)), query, (r) => r[1], (r) => r[2]);
          if (marca) filtered = filtered.filter((r) => normalizeSearch(r[1]) === marca);
          if (apenas5g) {
            const detalhes = await loadDetalhes(env);
            if (detalhes) filtered = filtered.filter((r) => detalhes["n" + r[0]]?.g5 === true);
          }
          const total = filtered.length;
          const slice = filtered.slice(page.offset, page.offset + page.limit);
          return jsonResponse({
            ok: true, fonte: "kv", keyPresent, total,
            limit: page.limit, offset: page.offset,
            hasMore: page.offset + slice.length < total,
            data: slice.map(rowToSummary)
          }, 200, { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=600", "X-Data-Source": "kv" });
        }
        let resultados = Object.values(SAMPLE_MODELS);
        if (query) resultados = sortSearch(resultados.filter((m) => matchesSearch([m.brand, m.name, m.nid], query)), query, (m) => m.brand, (m) => m.name);
        if (marca) resultados = resultados.filter((m) => normalizeSearch(m.brand) === marca);
        if (apenas5g) resultados = resultados.filter((m) => m.specs && m.specs.g5 === true);
        return jsonResponse({
          ok: true, fonte: "fallback", keyPresent, total: resultados.length,
          limit: page.limit, offset: page.offset, hasMore: false,
          data: resultados.slice(page.offset, page.offset + page.limit).map((r) => ({
            nid: r.nid, brand: r.brand, name: r.name, so: r.specs?.so || "N/D",
            cameraMp: r.specs?.camera?.mp || 0, ramGb: r.specs?.ram || 0, cpuGhz: cpuGhzDeTexto(r.specs?.cpu),
            telaPolegadas: r.specs?.tela?.polegadas || 0, notaGeral: r.scores?.hardware || 9
          }))
        }, 200, { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=60", "X-Data-Source": "fallback" });
      }

      if (path === "/api/fichas/comparar") {
        const idA = url.searchParams.get("a") || url.searchParams.get("id1");
        const idB = url.searchParams.get("b") || url.searchParams.get("id2");
        if (!idA || !idB) return jsonResponse({ ok: false, code: "PARAMS_REQUIRED", message: "Informe a e b." }, 400);
        const devA = await findDevice(env, idA);
        const devB = await findDevice(env, idB);
        if (!devA || !devB) return jsonResponse({ ok: false, code: "DEVICE_NOT_FOUND", message: "Um dos aparelhos nao foi encontrado." }, 404, { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=60" });
        const cam = (d) => d.data.cameraMp ?? d.data.specs?.camera?.mp ?? 0;
        const bat = (d) => d.data.detalhes?.bateriaMah ?? d.data.specs?.bateria?.mah ?? 0;
        const ram = (d) => d.data.ramGb ?? d.data.specs?.ram ?? 0;
        const ghz = (d) => d.data.cpuGhz ?? cpuGhzDeTexto(d.data.specs?.cpu);
        return jsonResponse({
          ok: true, fonte: devA.fonte, aparelhoA: devA.data, aparelhoB: devB.data,
          comparativo: {
            melhorCamera: cam(devA) >= cam(devB) ? devA.data.name : devB.data.name,
            maiorBateria: bat(devA) >= bat(devB) ? devA.data.name : devB.data.name,
            maiorRam: ram(devA) >= ram(devB) ? devA.data.name : devB.data.name,
            maiorCpuGhz: (ghz(devA) || ghz(devB)) ? (ghz(devA) >= ghz(devB) ? devA.data.name : devB.data.name) : null
          }
        }, 200, { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=600", "X-Data-Source": devA.fonte });
      }

      if (path.startsWith("/api/fichas/")) {
        const idOrNid = decodeURIComponent(path.replace("/api/fichas/", "")).trim();
        if (!idOrNid || idOrNid.includes("/")) return jsonResponse({ ok: false, code: "NOT_FOUND", message: "Rota nao encontrada." }, 404, { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=60" });
        const found = await findDevice(env, idOrNid);
        if (!found) {
          return jsonResponse({ ok: false, code: "DEVICE_NOT_FOUND", message: "Aparelho nao encontrado no catalogo." }, 404, { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=60" });
        }
        return jsonResponse({ ok: true, fonte: found.fonte, data: found.data }, 200,
          { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400", "X-Data-Source": found.fonte });
      }

      return jsonResponse({ ok: false, code: "NOT_FOUND", message: "Rota nao encontrada." }, 404, { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=60" });
    } catch (err) {
      return jsonResponse({ ok: false, code: "INTERNAL_ERROR", message: "Erro interno no preview." }, 503);
    }
}

function rateHeaders(headers, rl) {
  headers.set("X-RateLimit-Limit", String(RATE_LIMIT_MAX));
  headers.set("X-RateLimit-Remaining", String(rl.remaining));
  headers.set("X-RateLimit-Reset", String(Math.ceil(rl.resetAt / 1000)));
}

export default {
  async fetch(request, env, ctx) {
    const rl = request.method === "OPTIONS"
      ? { limited: false, remaining: RATE_LIMIT_MAX, resetAt: Date.now() + 60000 }
      : rateLimitInfo(request);
    const url = new URL(request.url);
    let cacheKey = null;
    if (request.method === "GET" && typeof caches !== "undefined") {
      const kp = "0"; // chave nao validada = sem chave: mesmo cache publico
      cacheKey = new Request(url.origin + url.pathname + url.search + (url.search ? "&" : "?") + "__kp=" + kp + "&__v=cpu-ghz-resumo-v1-20261215", { method: "GET" });
      try {
        const hit = await caches.default.match(cacheKey);
        if (hit && !rl.limited) {
          const headers = new Headers(hit.headers);
          rateHeaders(headers, rl);
          headers.set("X-Edge-Cache", "HIT");
          return new Response(hit.body, { status: hit.status, headers });
        }
      } catch (e) { /* cache de borda e otimizacao, nunca quebra a leitura */ }
    }
    const res = await handleFetch(request, env, ctx, rl);
    const headers = new Headers(res.headers);
    rateHeaders(headers, rl);
    if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
    if (request.method === "GET") headers.set("X-Edge-Cache", "MISS");
    const out = new Response(res.body, { status: res.status, headers });
    if (cacheKey && out.status === 200 && headers.get("X-Data-Source") !== "fallback" &&
        (headers.get("Cache-Control") || "").includes("s-maxage")) {
      try { ctx.waitUntil(caches.default.put(cacheKey, out.clone())); } catch (e) {}
    }
    return out;
  }
};
