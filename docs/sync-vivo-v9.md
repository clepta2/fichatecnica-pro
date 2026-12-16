# Sync com o Worker vivo v9 — divergências e gates

Data: 2026-12-15. Worker `fichatecnica-pro-api` (conta fichatecnica), versão
v9 `32eddb41-39f4-4844-a851-19d316ca6f44`, deployment
`8d8d06cf-9762-4aed-8fd0-352141409c0f` a 100%, conferido via API Cloudflare
(só leitura). A v8 (`6e5beaf1`) foi superada pela frente IL, que removeu o
campo `marketplace` do health/home e o binding `MARKETPLACE_URL`; este sync
mira a v9 vigente. Catálogo no KV: 7.707 aparelhos / 119 marcas, health
`preview:false`, fonte `kv`. Cron semanal no PC3 atualiza o KV; nenhum dado
de catálogo/KV foi commitado neste sync.

## O que este sync faz

- `worker.js` do repo passa a ser o código vivo v9 (módulo único, sem
  bundle), idêntico exceto comentário de cabeçalho: catálogo/detalhes/
  imagens lidos do KV (`FICHAS_KV`) com fallback hardcoded de 2 modelos/
  25 marcas, foto respondendo JSON via KV sem chamar R2, sem chave
  obrigatória, chave não verificada não eleva limites, paginação com teto
  (`limit` ≤ 50, `offset` ≤ 20.000, dump recusado), busca KV com
  `Cache-Control: public, max-age=300`, rate limit leve por IP (60/min),
  só GET/OPTIONS, `/comparar` antes da rota genérica `/api/fichas/:id`.
- O `worker.js` antigo da main exigia chave por prefixo (`ft_live_` etc.
  elevava sem verificação), chamava R2 (`FICHAS_R2`), não lia o KV e
  devolvia `marketplace` com host removido.
- Resíduo textual herdado do vivo: duas mensagens de erro ainda dizem
  "preview" (sem efeito funcional; health já é `preview:false`).

## Divergências vivo × repo (não resolvidas neste lote)

- Binding KV só no vivo: o vivo tem `FICHAS_KV` (kv_namespace) + vars
  `API_VERSION`, `DEFAULT_CACHE_TTL`, `ENVIRONMENT` (sem
  `MARKETPLACE_URL` desde a v9). O `wrangler.toml` da main **não** declara
  KV, declara R2 `FICHAS_R2` (bucket banido, 403/10003 — sem binding no
  vivo, não tentar R2 nem contornar) e traz `account_id` e
  `MARKETPLACE_URL` no texto.
- `redact_query_string=true` só no vivo (observability); o `wrangler.toml`
  só declara observability ligada, sem redact.
- **Não publicar do repo** (merge com Workers Builds, `wrangler deploy`)
  sem antes: declarar o binding `FICHAS_KV` e o redact no `wrangler.toml`,
  remover o binding R2 e o `MARKETPLACE_URL`, e confirmar se Workers
  Builds está ligado nesta conta/branch. Publicar como está derrubaria o
  catálogo KV (fallback de 2 modelos) e tentaria o R2 banido.
- SDK/README/min não tocados: `fichatecnica-pro.min.js` já está
  sintaticamente quebrado na main (registrado no PR #2).

## PRs abertos: ordem/conflitos

- #1 README (só `README.md`): sem conflito de arquivo com este sync;
  o texto "Worker ainda não lê do KV" fica desatualizado após este sync
  e precisa de ajuste antes do merge.
- #2 SDK (`fichatecnica-pro.js`, `wrangler.toml`, `worker.js`): conflita
  em `worker.js` com este sync — a parte de `worker.js` do #2 (fallback
  marketplace vazio) já está superada aqui; reaplicar só SDK + wrangler
  sobre este sync ou fechar e reabrir.
- Ordem sugerida: este sync primeiro (repo = produção no worker), depois
  #1 com texto corrigido e #2 refeito sem `worker.js`. Merge e deploy são
  decisão do dono; este PR é draft.
