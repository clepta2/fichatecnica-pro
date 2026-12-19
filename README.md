# FichaTecnica Pro — API de fichas técnicas de smartphones

Catálogo de especificações de smartphones (7.707 modelos / 119 marcas no
catálogo atual) servido por um Cloudflare Worker com dados em KV.

[![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-yellow.svg)](#)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-orange.svg)](#)
[![License: Proprietary](https://img.shields.io/badge/License-Propriet%C3%A1ria-red.svg)](LICENSE)

## Host oficial

`https://fichatecnica-pro-api.fichatecnica-api.workers.dev`

## Acesso

- **Leitura pública, sem chave obrigatória.** Não é preciso cadastro nem token.
- Não há validação de chave nesta API: enviar `Authorization` ou `x-api-key`
  (válidos ou inventados) é ignorado e tratado exatamente como sem chave —
  mesma cota, mesmo cache, mesmo resultado. A resposta da busca traz
  `keyPresent: false` enquanto não existir validação real no servidor.
- **Somente leitura:** apenas `GET`/`OPTIONS`. `POST`/`PUT`/`DELETE`
  respondem `405` com `Allow: GET, OPTIONS`.
- **Antiabuso:** limite de 60 requisições/minuto por IP. Toda resposta traz
  `X-RateLimit-Limit`, `X-RateLimit-Remaining` e `X-RateLimit-Reset`
  (expostos ao navegador via `Access-Control-Expose-Headers`); ao estourar,
  `429` com `Retry-After`.
- **Cache:** respostas de leitura são públicas e cacheáveis
  (`Cache-Control: public, max-age=300, s-maxage=3600, stale-while-revalidate=600`
  na busca; prazos maiores em marcas/item/foto).

## Endpoints

| Rota | Descrição |
| --- | --- |
| `GET /health` | Estado do serviço, total de modelos e marcas |
| `GET /api/fichas/busca?q=Galaxy&limit=20&offset=0` | Busca por texto/marca (`marca=`, `apenas5g=true`); `limit` máx. 50 |
| `GET /api/fichas/marcas` | Lista de marcas |
| `GET /api/fichas/:id` | Ficha de um aparelho por `nid` ou slug (ex.: `10320`, `samsung-galaxy-s26-ultra`) |
| `GET /api/fichas/comparar?a=10320&b=10421` | Comparativo entre dois aparelhos |
| `GET /api/ficha-foto?nid=10320` | Caminho da foto do aparelho (JSON) |

Exemplo:

```bash
curl "https://fichatecnica-pro-api.fichatecnica-api.workers.dev/api/fichas/busca?q=Galaxy"
```

```javascript
const r = await fetch("https://fichatecnica-pro-api.fichatecnica-api.workers.dev/api/fichas/busca?q=Galaxy");
const { total, limit, data } = await r.json();
```

## Desenvolvimento

- `worker.js` — código do Worker (módulo único, catálogo via binding KV
  `FICHAS_KV`, com fallback embutido).
- `test.js` — testes locais sem rede: `node test.js` (chave falsa = sem
  chave, headers de cota, `405` em escrita).
- CI (`.github/workflows/ci.yml`): `node --check worker.js` + `node test.js`
  em push/PR para `main`.

## Licença

Proprietária — todos os direitos reservados. Veja [LICENSE](LICENSE). Copyright (c) 2026 clepta2.
