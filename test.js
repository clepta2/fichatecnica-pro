// Testes da FichaTecnica Pro API (sem chave, somente leitura).
// Uso: node test.js            -> smoke na API viva
//      FICHA_BASE=http://... node test.js
const BASE = process.env.FICHA_BASE || 'https://fichatecnica-pro-api.fichatecnica-api.workers.dev';
let falhas = 0;
function ok(cond, nome, extra='') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${nome}${extra ? ' — ' + extra : ''}`);
  if (!cond) falhas++;
}
async function get(path) {
  const r = await fetch(BASE + path, { headers: { 'User-Agent': 'fichatecnica-pro-test' } });
  let body = null; try { body = await r.json(); } catch {}
  return { status: r.status, body };
}
(async () => {
  const health = await get('/health');
  ok(health.status === 200 && health.body?.ok === true, 'health 200 ok');
  ok((health.body?.totalModelsCataloged || 0) >= 7700, 'health total >= 7700', String(health.body?.totalModelsCataloged));
  ok((health.body?.totalBrands || 0) >= 100, 'health marcas >= 100', String(health.body?.totalBrands));

  const busca = await get('/api/fichas/busca?q=' + encodeURIComponent('Xiaomi 15'));
  ok(busca.status === 200 && busca.body?.total > 0, 'busca marca+nome Xiaomi 15', 'total=' + busca.body?.total);
  ok((busca.body?.data || []).every(x => /xiaomi/i.test(x.brand)), 'busca só retorna a marca pedida');

  const detalhe = await get('/api/fichas/9872');
  ok(detalhe.status === 200 && detalhe.body?.data?.brand === 'Xiaomi', 'detalhe por nid');
  const price = detalhe.body?.data?.detalhes?.price;
  ok(price === null || (typeof price === 'number' && price > 0 && price < 30000),
     'preço nulo ou plausível (0-30000)', 'price=' + price);

  const marcas = await get('/api/fichas/marcas');
  ok(marcas.status === 200, 'marcas 200');

  const post = await fetch(BASE + '/api/fichas/busca?q=x', { method: 'POST' });
  ok(post.status === 405, 'POST recusado 405 (somente leitura)', String(post.status));
  const del = await fetch(BASE + '/health', { method: 'DELETE' });
  ok(del.status === 405, 'DELETE recusado 405', String(del.status));

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTodos os testes passaram');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error('ERRO', e); process.exit(1); });
