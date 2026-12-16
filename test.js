// Testes da FichaTecnica Pro API (sem chave, somente leitura).
// Uso: node test.js            -> smoke na API viva
//      FICHA_BASE=http://... node test.js
const BASE = process.env.FICHA_BASE || 'https://fichatecnica-pro-api.fichatecnica-api.workers.dev';
let falhas = 0;
function ok(cond, nome, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${nome}${extra ? ' — ' + extra : ''}`);
  if (!cond) falhas++;
}
async function get(path) {
  const r = await fetch(BASE + path, { headers: { 'User-Agent': 'fichatecnica-pro-test' } });
  let body = null; try { body = await r.json(); } catch {}
  return { status: r.status, body, headers: r.headers };
}
(async () => {
  const health = await get('/health');
  ok(health.status === 200 && health.body?.ok === true, 'health 200 ok');
  ok((health.body?.totalModelsCataloged || 0) >= 7729, 'health total >= 7729', String(health.body?.totalModelsCataloged));
  ok((health.body?.totalBrands || 0) >= 119, 'health marcas >= 119', String(health.body?.totalBrands));
  ok(health.body?.precoQualidade?.moeda === 'BRL', 'health precoQualidade BRL');

  const busca = await get('/api/fichas/busca?q=' + encodeURIComponent('Xiaomi 15'));
  ok(busca.status === 200 && busca.body?.total > 0, 'busca marca+nome Xiaomi 15', 'total=' + busca.body?.total);
  ok((busca.body?.data || []).every(x => /xiaomi/i.test(x.brand)), 'busca só retorna a marca pedida');
  ok(busca.body?.data?.[0]?.name === '15', 'exato Xiaomi 15 vem primeiro', busca.body?.data?.[0]?.name);
  ok(typeof busca.body?.data?.[0]?.cpuGhz === 'number' && busca.body.data[0].cpuGhz > 0,
     'resumo traz cpuGhz', String(busca.body?.data?.[0]?.cpuGhz));
  ok(busca.body?.keyPresent === false, 'keyPresent false sem chave validada');
  ok(busca.headers.get('x-ratelimit-limit') === '60', 'header de cota 60/min');

  const outlier = await get('/api/fichas/9872');
  ok(outlier.status === 200 && outlier.body?.data?.brand === 'Xiaomi', 'detalhe por nid');
  ok(!('price' in (outlier.body?.data?.detalhes || {})), 'preço outlier oculto (sem campo price)');
  ok(outlier.body?.data?.detalhes?.precoInfo?.qualidade === 'outlier', 'precoInfo outlier declarado');

  const semPreco = await get('/api/fichas/10461');
  ok(semPreco.body?.data?.detalhes?.precoInfo?.exibir === false, 'sem preço não exibe');

  const comparar = await get('/api/fichas/comparar?a=10171&b=9769');
  ok(comparar.status === 200 && !!comparar.body?.comparativo?.maiorCpuGhz, 'comparar maiorCpuGhz');

  const marcas = await get('/api/fichas/marcas');
  ok(marcas.status === 200, 'marcas 200');

  const post = await fetch(BASE + '/api/fichas/busca?q=x', { method: 'POST', headers: { 'User-Agent': 'fichatecnica-pro-test' } });
  ok(post.status === 405, 'POST recusado 405 (somente leitura)', String(post.status));
  const del = await fetch(BASE + '/health', { method: 'DELETE', headers: { 'User-Agent': 'fichatecnica-pro-test' } });
  ok(del.status === 405, 'DELETE recusado 405', String(del.status));

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTodos os testes passaram');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error('ERRO', e); process.exit(1); });
