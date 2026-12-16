# Scraper do catálogo (incremental, anti-429)

Coletor usado para manter o catálogo da API atualizado a partir da fonte
pública de fichas. Roda em cron semanal no servidor do dono; este arquivo é
a fonte sincronizada do que está instalado lá.

## Como o 429 é evitado (não contornado)
- 1 requisição por vez, intervalo mínimo de 5 s + jitter.
- Cache em disco por `nid`: página coletada nunca é rebuscada; 404 fica
  30 dias em cache negativo; revalidação com ETag/Last-Modified.
- 429 ou página de verificação: a rodada para na hora e grava cooldown
  (Retry-After ou 24 h). Sem captcha, sem rotação de proxy/IP, sem bypass.
- 5xx/rede: backoff 30/120/600 s, no máximo 3 tentativas.
- Teto de 120 requisições por rodada; descoberta só de `nid` acima do
  máximo conhecido.

## Parser e resumo
- Decode pelo charset declarado, com fallback iso-8859-1 (ler iso-8859-1
  como utf-8 envenenava os rótulos).
- A fonte usa duas listas paralelas rótulos × valores (booleanos via
  ícone ok/wrong); o parser mapeia as seções para o schema da API
  (scores, sensores, 5G/NFC/flash/expansível, rede, bateria, proteção...).
- Linha de catálogo completa: SO curto (incl. HarmonyOS/Windows/Symbian),
  MP, RAM em GB (MB de feature phone convertido), GHz máximo (aceita
  MHz e vírgula) e nota.
- Placeholder com specs vazias não entra no catálogo; toda rodada
  preenche vazias existentes antes de descobrir novos
  (`--preencher-vazias` faz só isso).

## Publicação
`--publicar` grava os arquivos do catálogo + manifesto no KV
(chaves `catalogo:fichas-*.js`). Credenciais só por variável de ambiente
no servidor, nunca no script.
