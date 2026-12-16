import worker from "./worker.js";
// Catalogo KV mockado no formato real das linhas [nid,brand,name,so,cameraMp,ramGb,?,tela,resolucao,nota]
const rows = [
  ["9872", "Xiaomi", "15 Ultra", "Android 15", 50, 8, 0, 6.7, "1440x3200", 9],
  ["9769", "Xiaomi", "15 Pro", "N/D", 50, 8, 0, 6.7, "1440x3200", 8],
  ["9768", "Xiaomi", "15", "N/D", 50, 8, 0, 6.4, "1200x2670", 7.8],
  ["10198", "Xiaomi", "17", "Android 16", 50, 8, 0, 6.3, "1220x2656", 9],
  ["9678", "Apple", "iPhone 16 Plus", "iOS 18", 48, 6, 0, 6.7, "1290x2796", 9],
  ["9105", "Samsung", "Galaxy S24", "Android 14", 50, 10, 0, 6.2, "1080x2340", 8.2],
  ["1", "Xiaomi", "Redmi Note 13", "Android 13", 108, 8, 0, 6.67, "1080x2400", 8],
];
const env = {
  API_VERSION: "1.0.0",
  FICHAS_KV: {
    async get(key) {
      if (key === "catalogo:fichas-catalogo.js") return "var catalogo = " + JSON.stringify(rows) + ";";
      if (key === "meta:ficha-catalogo-manifesto") return JSON.stringify({ catalogo: { aparelhos: rows.length, marcas: 3 }, coletado_em: "2026-12-15T00:00:00Z" });
      return null;
    },
  },
};
let fails = 0; const ok = (n, c) => { console.log(c ? "PASS" : "FAIL", n); if (!c) fails++; };
async function call(path, opts = {}) { const r = await worker.fetch(new Request("https://x" + path, opts), env, {}); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { r, j }; }

// Regressao: "Xiaomi 15" retornava total 0 embora o modelo exista (nid 9768)
const x15 = await call("/api/fichas/busca?q=" + encodeURIComponent("Xiaomi 15"));
ok("busca 'Xiaomi 15' acha o modelo", x15.r.status === 200 && x15.j.total >= 3);
ok("busca 'Xiaomi 15' exato primeiro", x15.j.data[0] && x15.j.data[0].nid === "9768" && x15.j.data[0].id === "xiaomi-15");
const x15u = await call("/api/fichas/busca?q=" + encodeURIComponent("xiaomi 15 ultra"));
ok("busca 'xiaomi 15 ultra' exato primeiro", x15u.j.total >= 1 && x15u.j.data[0].nid === "9872");
const redmi = await call("/api/fichas/busca?q=" + encodeURIComponent("redmi note 13"));
ok("busca 'redmi note 13' acha", redmi.j.total === 1 && redmi.j.data[0].brand === "Xiaomi");
const iphone = await call("/api/fichas/busca?q=" + encodeURIComponent("iPhone 16"));
ok("busca 'iPhone 16' continua achando", iphone.j.total >= 1 && iphone.j.data[0].nid === "9678");
const galaxy = await call("/api/fichas/busca?q=" + encodeURIComponent("samsung galaxy s24"));
ok("busca 'samsung galaxy s24' acha", galaxy.j.total === 1 && galaxy.j.data[0].nid === "9105");
const nada = await call("/api/fichas/busca?q=zzzzinexistente123");
ok("busca inexistente total 0", nada.r.status === 200 && nada.j.total === 0);
const nid = await call("/api/fichas/busca?q=9768");
ok("busca por nid exato", nid.j.total >= 1 && nid.j.data.some((d) => d.nid === "9768"));
const marca = await call("/api/fichas/busca?marca=xiaomi&q=15");
ok("marca+q continua", marca.j.total === 3 && marca.j.data[0].nid === "9768");

// Sem chave obrigatoria; chave inventada = sem chave
const sem = await call("/api/fichas/busca?q=Galaxy");
const falsa = await call("/api/fichas/busca?q=Galaxy", { headers: { "x-api-key": "inventada-123", "Authorization": "inventado" } });
ok("busca sem chave 200 keyPresent:false", sem.r.status === 200 && sem.j.keyPresent === false);
ok("chave falsa = sem chave (keyPresent/total/limit)", falsa.j.keyPresent === false && falsa.j.total === sem.j.total && falsa.j.limit === sem.j.limit);
for (const [n, x] of [["sem", sem], ["falsa", falsa]]) {
  ok(n + " rate headers", x.r.headers.get("x-ratelimit-limit") === "60" && x.r.headers.get("x-ratelimit-remaining") !== null && x.r.headers.get("x-ratelimit-reset") !== null);
  ok(n + " expose", /X-RateLimit-Limit/.test(x.r.headers.get("access-control-expose-headers") || ""));
}
// Publica somente leitura
for (const m of ["PUT", "DELETE", "POST", "PATCH"]) { const x = await call("/api/fichas/busca?q=Galaxy", { method: m }); ok(m + " 405 Allow", x.r.status === 405 && /GET/.test(x.r.headers.get("allow") || "")); }
const health = await call("/health");
ok("health 200", health.r.status === 200 && health.j.ok === true);
console.log(fails ? fails + " falhas" : "todos ok"); process.exit(fails ? 1 : 0);
