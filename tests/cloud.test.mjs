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

async function worker(entry="cloud/worker.mjs"){
  const result=await build({
    entryPoints:[entry],bundle:true,format:"esm",platform:"browser",target:"es2022",write:false,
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

import {prepare} from "../tools/paquete-ec.mjs"
import {keys,localBucket,unpack} from "../cloud/transfer.mjs"

test("EC independiente con D1 · alta privada, importación, sesiones y descargas",async t=>{
  const app=await worker("cloud/independent.mjs"),{DB}=example(t),secret=token(),adminPass=token(),guestPass=token()
  const env={DB,EC_CLAVE:secret,ASSETS:{fetch:()=>new Response("EC | Archivo Fiscal")}}
  const root="https://prueba.example.test"
  const send=(path,body,cookie="",extra={},runtime=env)=>{
    const multiple=body instanceof FormData,bytes=body instanceof Uint8Array
    const headers={origin:root,"X-Folio":"1",cookie}
    if(bytes)Object.assign(headers,{"content-type":"application/octet-stream","content-length":String(body.byteLength)})
    else if(body&&!multiple)headers["content-type"]="application/json"
    const request=new Request(root+"/api/"+path,{method:body?"POST":"GET",headers:{...headers,...extra},body:multiple||bytes?body:JSON.stringify(body)})
    return app.fetch(request,runtime)
  }
  const sid=r=>r.headers.get("set-cookie")?.split(";")[0]
  const pdf="%PDF-1.7\n"+token()+"\n%%EOF",xml="<Factura/>"
  const pack=await prepare(secret,["Autor","Lector"],[{issued:"2026-01-31",description:"Prueba",files:[new File([pdf],"uno.pdf"),new File([xml],"uno.xml")]}])
  assert.equal((await app.fetch(new Request(root),env)).headers.get("X-Frame-Options"),"DENY")
  assert.ok(!Buffer.from(pack).includes("Prueba"))
  assert.equal((await send("sesion",undefined,"",{},{DB})).status,503)
  assert.equal((await (await send("sesion")).json()).initialize,true)
  assert.equal((await send("facturas")).status,401)
  assert.equal((await send("instalar",pack,"",{origin:"https://otra.example.test"})).status,403)
  const bad=pack.slice();bad[99]^=1
  assert.equal((await send("instalar",bad)).status,400)
  assert.equal((await send("instalar",pack,"",{},{DB,EC_CLAVE:token()})).status,400)
  const first=await send("instalar",pack)
  assert.equal(first.status,201)
  const previous=await first.json()
  const {code,user}=await (await send("instalar",pack)).json()
  assert.equal(user,"autor")
  assert.equal((await send("activar",{code:previous.code,user,password:adminPass})).status,400)
  assert.equal((await send("facturas")).status,401)
  const a=sid(await send("activar",{code,user,password:adminPass}))
  assert.ok(a)
  assert.equal((await send("instalar",pack)).status,409)
  const invite=await (await send("invitar",{},a)).json()
  assert.equal(new URL(invite.link).origin,root)
  const b=sid(await send("activar",{code:new URLSearchParams(new URL(invite.link).hash.slice(1)).get("activar"),user:"lector",password:guestPass}))
  assert.ok(b)
  const list=await (await send("facturas",undefined,b)).json()
  assert.equal(list.invoices.length,1)
  assert.equal(list.invoices[0].files.length,2)
  for(const [file,data] of [["pdf",pdf],["xml",xml]]){
    const api="archivo?id="+list.invoices[0].id+"&tipo="+file
    assert.equal((await send(api)).status,401)
    const r=await send(api,undefined,b)
    assert.equal(r.status,200)
    assert.equal(await r.text(),data)
  }
  const form=new FormData(),long="%PDF-1.7\n"+token().repeat(12500)+"\n%%EOF"
  form.set("issued","2026-02-10");form.set("description","Recibo")
  form.set("file",new File([long],"prueba.pdf"))
  const put=await send("facturas",form,b)
  assert.equal(put.status,201)
  const item=await put.json()
  const loaded=await send("archivo?id="+item.id+"&tipo=pdf",undefined,a)
  assert.equal((await loaded.text())===long,true)
  assert.equal((await send("sesion",undefined,a,{},{DB,EC_CLAVE:token()})).status,503)
  assert.equal((await send("salir",{},a)).status,200)
  assert.equal((await send("facturas",undefined,a)).status,401)
  assert.ok(sid(await send("entrar",{user,password:adminPass})))
  assert.equal((await send("facturas",undefined,b)).status,200)
  const testBucket=localBucket(DB)
  await testBucket.put("test",new Uint8Array(5))
  await testBucket.delete("test")
  assert.equal(await testBucket.get("test"),null)
  await assert.rejects(unpack((await keys(token())).transport,pack))
})
