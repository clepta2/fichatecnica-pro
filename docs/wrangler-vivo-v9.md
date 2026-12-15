# wrangler.toml alinhado ao vivo v9

Worker `fichatecnica-pro-api`, versão viva v9
`32eddb41-39f4-4844-a851-19d316ca6f44` (deployment
`8d8d06cf-9762-4aed-8fd0-352141409c0f` a 100%, conferido via API só
leitura em 2026-12-15). Este lote mexe só em `wrangler.toml` e neste doc;
não faz deploy e não altera produção.

## O que mudou no wrangler.toml

- Declarado `[[kv_namespaces]]` com binding `FICHAS_KV` e o id do
  namespace já ligado no vivo v9 (conferido pelo binding da versão e pela
  lista de namespaces da conta; o id é identificador, não é segredo —
  nenhum token entra no repo).
- Observability igual à do vivo: `enabled = true`,
  `head_sampling_rate = 1`, `redact_query_string = true`, logs
  habilitados/persistidos com invocation logs, traces desligados.
- Removido `[[r2_buckets]]` (`FICHAS_R2`): R2 está banido nesta conta
  (403/10003) e o vivo não usa R2 — catálogo e fotos vêm do KV. Não
  redeclarar R2 sem destravar a conta e testar.
- Removido `MARKETPLACE_URL` das vars: a v9 tirou esse binding e o campo
  `marketplace` das respostas; a API é só Cloudflare, leitura pública,
  sem chave obrigatória.
- Removido `account_id`: o Wrangler resolve a conta pelo login e o
  Workers Builds pela conta conectada / `CLOUDFLARE_ACCOUNT_ID` do
  ambiente. Se o build apontar para outra conta, corrigir no Builds,
  não voltar o id para o repo.
- Preservados: `name`, `main = "worker.js"`,
  `compatibility_date = "2026-10-01"`, `workers_dev = true` e as vars
  `ENVIRONMENT`/`API_VERSION`/`DEFAULT_CACHE_TTL` com os valores do vivo.

## Ordem de merge e deploy (declarada)

1. PR #3 (sync `worker.js` = vivo v9) e este PR são disjuntos
   (`worker.js`+`docs/sync-vivo-v9.md` × `wrangler.toml`+este doc) e
   podem mergear em qualquer ordem entre si.
2. **Nenhum deploy a partir do repo antes dos dois mergeados**: com só
   um deles, o repo publicaria ou o worker antigo (exige chave, chama
   R2) ou a config nova sobre código velho.
3. Antes do primeiro deploy pelo repo, confirmar o Workers Builds deste
   Worker: repositório/branch conectados, root directory, build command
   e deploy command (`npx wrangler deploy`), e que a conta do build é a
   mesma do vivo. Sem essa confirmação, merge não deve disparar
   publicação automática.
4. PR #1 (README): texto "Worker ainda não lê do KV" fica desatualizado
   com o sync; corrigir antes de mergear.
5. PR #2 (SDK): conflita em `worker.js` com o #3 e a parte de
   `wrangler.toml` dele fica superada por este PR; reaplicar só o SDK
   sobre a main pós-sync ou fechar/reabrir. O
   `fichatecnica-pro.min.js` quebrado segue registrado lá.

## Dados / cron PC3

O conteúdo do KV (catálogo) não vive no repo. A atualização da base de
ficha técnica dependia de cron no PC3 (baixar arquivos e atualizar o
KV); esse fluxo continua fora deste lote — não reiniciar Docker/serviços
do PC3 sem aprovação, e nenhum dado de catálogo é commitado aqui.

## Rollback

Fechar este PR e apagar a branch `fix/wrangler-vivo-v9`. Produção segue
na v9 intocada; nada aqui foi publicado.
