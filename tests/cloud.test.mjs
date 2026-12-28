import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {DatabaseSync} from "node:sqlite"
import {token} from "../cloud/privacy.mjs"
import {issue} from "../cloud/credentials.mjs"
import {build} from "esbuild"
import {readBundle} from "../lib/initial.ts"
import {seal} from "../server/security.mjs"
import {randomBytes} from "node:crypto"

async function worker(){
  const result=await build({
    entryPoints:["cloud/worker.mjs"],bundle:true,format:"esm",platform:"browser",target:"es2022",write:false,
    define:{FOLIO_SETUP_ENABLED:"false"},
    plugins:[{name:"assets",setup(b){
      b.onResolve({filter:/^folio:assets$/},()=>({path:"folio:assets",namespace:"views"}))
      b.onLoad({filter:/.*/,namespace:"views"},()=>({contents:"export const assets={}"}))
    }}]
  })
  return (await import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].contents).toString("base64"))).default
}
function example(t){
  const db=new DatabaseSync(":memory:")
  t.after(()=>db.close())
  for(const sql of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync("drizzle/"+sql,"utf8"))
  const DB={
    prepare(sql){
      const stmt=db.prepare(sql)
      return {args:[],bind(...args){this.args=args;return this},
        first(){return stmt.get(...this.args)},all(){return {results:stmt.all(...this.args)}},
        run(){return {meta:stmt.run(...this.args)}}}
    },
    batch(writes){
      db.exec("BEGIN")
      try{const results=writes.map(w=>w.run());db.exec("COMMIT");return results}catch(e){db.exec("ROLLBACK");throw e}
    }
  }
  const store=new Map()
  const BUCKET={
    put(k,body){store.set(k,body)},
    get(k){return store.has(k)?{arrayBuffer:()=>store.get(k).buffer}:null},
    delete(k){store.delete(k)}
  }
  return {DB,BUCKET,store,FOLIO_NOMBRE_1:"Uno",FOLIO_NOMBRE_2:"Dos",FOLIO_SALT:token(),FOLIO_MASTER:token(),FOLIO_PEPPER:token(),FOLIO_ORIGIN:"https://app.example.test",FOLIO_SETUP:"test"}
}
test("Acceso del módulo web con D1 y almacenamiento simulados",async t=>{
  const app=await worker(),env=example(t)
  const call=async(action,body,cookie="",method=body?"POST":"GET",more={})=>{
    const multi=body instanceof FormData
    const h={cookie,origin:env.FOLIO_ORIGIN,"X-Folio":"1",...more}
    if(body&&!multi)h["content-type"]="application/json"
    return app.fetch(new Request(env.FOLIO_ORIGIN+"/api/"+action,{headers:h,method,body:multi?body:JSON.stringify(body)}),env)
  }
  const sid=r=>r.headers.get("set-cookie")?.split(";")[0]
  assert.equal((await call("facturas")).status,401)
  assert.equal((await call("preparar",{})).status,401)
  assert.equal((await call("sesion",undefined,"","GET",{origin:"https://elsewhere.example.test"})).status,403)
  const password=token(),p2=token(),code=(await issue(env.DB,"uno")).code
  const first=await call("activar",{user:"uno",code,password})
  assert.equal(first.status,200)
  const a=sid(first)
  assert.ok(a?.startsWith("__Host-folio="))
  assert.equal((await call("activar",{user:"uno",code,password})).status,400)
  assert.equal((await call("entrar",{user:"uno",password:p2})).status,401)
  const link=(await (await call("invitar",{},a)).json()).link
  const invite=new URLSearchParams(new URL(link).hash.slice(1))
  const b=sid(await call("activar",{user:"dos",password:p2,code:invite.get("activar")}))
  assert.ok(b)
  assert.equal((await (await call("sesion",undefined,b)).json()).user.login,"dos")
  assert.equal((await call("invitar",{},b)).status,403)
  const form=new FormData()
  form.set("description","Ejemplo")
  form.set("issued","2025-06-05")
  const pdf="%PDF-1.7\n"+token()+"\n%%EOF"
  form.set("file",new File([pdf],"recibo.pdf"))
  const r=await call("facturas",form,a)
  assert.equal(r.status,201)
  const id=(await r.json()).id
  const item=(await (await call("facturas",undefined,b)).json()).invoices[0]
  assert.equal(item.id,id)
  assert.ok(!Buffer.from([...env.store.values()][0]).includes(pdf))
  const file="archivo?id="+id+"&tipo=pdf"
  assert.equal((await call(file)).status,401)
  assert.equal(await (await call(file,undefined,b)).text(),pdf)
  assert.equal((await call("facturas",{id,revision:1,action:"trash"},b,"PATCH")).status,200)
  assert.equal((await call("facturas",{id,revision:2,action:"restore"},a,"PATCH")).status,200)
  const next=token()
  assert.equal((await call("cambiar",{previous:password,password:next},a)).status,200)
  assert.equal((await call("facturas",undefined,a)).status,401)
  const c=sid(await call("entrar",{user:"uno",password:next}))
  assert.equal((await call("facturas",undefined,c)).status,200)
  await call("salir",{},c)
  assert.equal((await call("facturas",undefined,c)).status,401)
})
test("El navegador puede abrir un paquete cifrado de escritorio sin subir la llave",async()=>{
  const key=randomBytes(32),items=[{issued:"2025-05-12"},{},{}]
  const blob=seal(key,Buffer.from(JSON.stringify(items)),"FOLIO/import/v1")
  const bundle=new File([blob],"ejemplo.folio"),file=new File(["FOLIO1-"+key.toString("base64url")],"llave.txt")
  assert.deepEqual(await readBundle(bundle,file),items)
  await assert.rejects(readBundle(bundle,new File(["otra"],"otra.txt")))
})
