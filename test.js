import worker from "./worker.js";
const env={API_VERSION:"1.0.0"}; // sem FICHAS_KV -> fallback
let fails=0; const ok=(n,c)=>{console.log(c?"PASS":"FAIL",n); if(!c)fails++};
async function call(path,opts={}){const r=await worker.fetch(new Request("https://x"+path,opts),env,{});const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{} return {r,j}}
const sem=await call("/api/fichas/busca?q=Galaxy");
const falsa=await call("/api/fichas/busca?q=Galaxy",{headers:{"x-api-key":"inventada-123","Authorization":"inventado"}});
ok("busca sem chave 200 keyPresent:false",sem.r.status===200&&sem.j.keyPresent===false);
ok("chave falsa = sem chave (keyPresent/total/limit)",falsa.j.keyPresent===false&&falsa.j.total===sem.j.total&&falsa.j.limit===sem.j.limit);
for(const [n,x] of [["sem",sem],["falsa",falsa]]){
 ok(n+" rate headers",x.r.headers.get("x-ratelimit-limit")==="60"&&x.r.headers.get("x-ratelimit-remaining")!==null&&x.r.headers.get("x-ratelimit-reset")!==null);
 ok(n+" expose",/X-RateLimit-Limit/.test(x.r.headers.get("access-control-expose-headers")||""));
}
for(const m of ["PUT","DELETE","POST"]){const x=await call("/api/fichas/busca?q=Galaxy",{method:m});ok(m+" 405 Allow",x.r.status===405&&/GET/.test(x.r.headers.get("allow")||""))}
console.log(fails?fails+" falhas":"todos ok"); process.exit(fails?1:0);
