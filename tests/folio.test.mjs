import {snapshot,restore} from "../server/backup.mjs"
import test from "node:test"
import assert from "node:assert/strict"
import {randomBytes} from "node:crypto"
import {mkdtempSync,rmSync,readFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir} from "node:os"
import {Readable} from "node:stream"
import {createApp} from "../server/http.mjs"
import {matches,validDate} from "../lib/folio.ts"
import {DatabaseSync} from "node:sqlite"

const origin="https://archivo.example.test"
const rand=()=>randomBytes(25).toString("base64url")
const getCode=inv=>new URLSearchParams(new URL(inv.link).hash.slice(1)).get("activar")
const temp=(t,options={})=>{
  const dir=mkdtempSync(join(tmpdir(),"folio-test-"))
  const app=createApp({dir,origin,root:resolve("."),...options})
  t.after(()=>{app.close();rmSync(dir,{recursive:true,force:true})})
  async function call(path,{body,cookie,method=body?"POST":"GET",headers={}}={}){
    const multipart=body instanceof FormData
    const input=new Request(origin+path,{method,body:body?(multipart?body:JSON.stringify(body)):undefined})
    const req=Readable.from(body?[Buffer.from(await input.arrayBuffer())]:[])
    req.method=method
    req.url=path
    req.socket={remoteAddress:"127.0.0.1"}
    req.headers={host:new URL(origin).host,origin,"sec-fetch-site":"same-origin","x-folio":"1",cookie,
      "content-type":multipart?input.headers.get("content-type"):"application/json",...headers}
    const result={headers:{}}
    const res={
      setHeader(k,v){result.headers[k.toLowerCase()]=v},
      writeHead(status,values){result.status=status;for(const [k,v] of Object.entries(values))this.setHeader(k,v)},
      end(v){result.body=result.headers["content-type"].startsWith("application/json")?JSON.parse(v):v}
    }
    await app.handle(req,res)
    result.cookie=result.headers["set-cookie"]?.split(";")[0]
    return result
  }
  return {app,call,dir}
}
const activate=(call,user,password,inv)=>call("/api/activar",{body:{user,password,code:getCode(inv)}})
const enter=(call,user,password)=>call("/api/entrar",{body:{user,password}})
async function setup(t){
  const {app,call,dir}=temp(t)
  const password=rand(),second=rand(),link=app.users.invite("titular")
  const admin=await activate(call,"titular",password,link)
  assert.equal(admin.status,200)
  const invite=await call("/api/invitar",{cookie:admin.cookie,body:{}})
  assert.equal(invite.status,200)
  const guest=await activate(call,"socio",second,invite.body)
  assert.equal(guest.status,200)
  return {app,call,dir,admin,guest,password,second,link,invite:invite.body}
}

test("Búsqueda por fecha, mes, descripción y frase",()=>{
  const item={issued:"2025-08-18",description:"Gasolina, estación"}
  for(const q of ["gasolina","estacion","18/08/25","18-08-2025","2025-08-18","08/2025","ago 2025","buscar factura del 18 de agosto","factura de fecha 18 de agosto de 2025"])assert.ok(matches(item,q),q)
  for(const q of ["17/08/25","noviembre","12 agosto 2025","farmacia","18/08/2024"])assert.ok(!matches(item,q),q)
  assert.equal(validDate("2026-02-29"),false)
  assert.equal(validDate("2024-02-29"),true)
})
test("Acceso anónimo, rutas privadas y comprobación de origen",async t=>{
  const {call}=temp(t)
  const root=await call("/")
  assert.equal(root.status,200)
  assert.ok(root.headers["content-security-policy"].includes("frame-ancestors 'none'"))
  assert.equal((await call("/api/sesion")).body.user,null)
  for(const path of ["/api/facturas","/api/archivo?id=uno&tipo=pdf"])assert.equal((await call(path)).status,401)
  for(const path of ["/datos/almacen.key","/privado/Facturas.folio","/datos/folio.sqlite","/folio.cjs","/server/security.mjs","/.env"])assert.equal((await call(path)).status,404)
  for(const headers of [{origin:"https://otro.test"},{"x-folio":undefined},{host:"otro.test"},{"sec-fetch-site":"cross-site"}])assert.equal((await call("/api/entrar",{body:{},headers})).status,403)
})
test("Invitaciones caducadas o reemplazadas y contraseña corta",async t=>{
  const {app,call,dir}=temp(t)
  const old=app.users.invite("titular"),live=app.users.invite("titular"),pw=rand()
  assert.equal((await activate(call,"titular",pw,old)).status,400)
  assert.equal((await activate(call,"titular","corta",live)).status,400)
  const db=new DatabaseSync(join(dir,"folio.sqlite"))
  db.exec("UPDATE members SET expires=1")
  db.close()
  assert.equal((await activate(call,"titular",pw,live)).status,400)
})
test("Dos cuentas, una invitación por persona, permisos, cambio, salida y recuperación",async t=>{
  const {app,call,admin,guest,password,second,link,invite}=await setup(t)
  for(const flag of ["__Host-folio=","HttpOnly","SameSite=Strict","Secure","Path=/"])assert.ok(guest.headers["set-cookie"].includes(flag))
  assert.equal((await activate(call,"socio",rand(),invite)).status,400)
  assert.equal((await activate(call,"titular",rand(),link)).status,400)
  const a=admin.cookie,c=guest.cookie
  assert.equal((await call("/api/sesion",{cookie:a})).body.user.login,"titular")
  assert.equal((await call("/api/sesion",{cookie:c})).body.user.name,"Socio")
  assert.equal((await call("/api/invitar",{cookie:c,body:{}})).status,403)
  assert.equal((await call("/api/importar",{cookie:c,body:{}})).status,403)
  assert.equal((await call("/api/invitar",{cookie:a,body:{}})).status,409)
  assert.equal((await enter(call,"titular",second)).status,401)
  const previous=await enter(call,"Titular",password)
  assert.equal(previous.status,200)
  const next=rand()
  const changed=await call("/api/cambiar",{cookie:a,body:{previous:password,password:next}})
  assert.equal(changed.status,200)
  for(const cookie of [a,previous.cookie])assert.equal((await call("/api/facturas",{cookie})).status,401)
  assert.equal((await enter(call,"titular",password)).status,401)
  assert.equal((await enter(call,"titular",next)).status,200)
  assert.equal((await call("/api/facturas",{cookie:c})).status,200)
  assert.equal((await call("/api/salir",{cookie:changed.cookie,body:{}})).status,200)
  assert.equal((await call("/api/facturas",{cookie:changed.cookie})).status,401)
  const reset=app.users.invite("socio",true)
  assert.equal((await activate(call,"socio",rand(),reset)).status,200)
  assert.equal((await call("/api/facturas",{cookie:c})).status,401)
  assert.equal((await enter(call,"socio",second)).status,401)
})
test("PDF solo, XML posterior, descarga compartida, concurrencia y papelera",async t=>{
  const {call,admin,guest,dir}=await setup(t)
  const pdf=Buffer.from("%PDF-1.7\n%"+rand()+"\n%%EOF")
  const xml=Buffer.from('<Factura Fecha="2025-08-07">'+rand()+'</Factura>')
  function form(bytes,name,fields={}){
    const body=new FormData()
    for(const [k,v] of Object.entries({description:"Gasolina",issued:"2025-08-07",...fields}))body.set(k,String(v))
    body.append("file",new File([bytes],name))
    return body
  }
  const a=admin.cookie,c=guest.cookie
  const list=async cookie=>(await call("/api/facturas",{cookie})).body.invoices
  const add=(cookie,body)=>call("/api/facturas",{cookie,body})
  for(const bad of [form("otro","factura.pdf"),form("<otro/>","factura.xml"),form(pdf,"demo.txt"),form(pdf,"test.pdf",{issued:"2026-02-31"})])assert.equal((await add(a,bad)).status,400)
  const created=await add(a,form(pdf,"gasolina.pdf"))
  assert.equal(created.status,201)
  const id=created.body.id
  assert.equal((await list(c))[0].files.length,1)
  assert.equal((await add(c,form(pdf,"otra.pdf"))).status,409)
  assert.equal((await add(c,form(xml,"gasolina.xml",{id,revision:1}))).status,201)
  assert.equal((await list(a)).length,1)
  assert.equal((await list(a))[0].files.length,2)
  for(const [kind,expected] of [["pdf",pdf],["xml",xml]]){
    const result=await call("/api/archivo?id="+id+"&tipo="+kind,{cookie:c})
    assert.equal(result.status,200)
    assert.ok(result.body.equals(expected))
    assert.ok(result.headers["cache-control"].includes("no-store"))
    const db=readFileSync(join(dir,"folio.sqlite-wal"))
    assert.ok(!db.includes(expected))
  }
  const action=async(cookie,action,revision)=>(await call("/api/facturas",{cookie,method:"PATCH",body:{action,revision,id}})).status
  assert.equal(await action(c,"trash",1),409)
  assert.equal(await action(a,"favorite",2),200)
  assert.equal((await list(c))[0].favorite,true)
  assert.equal(await action(c,"trash",3),200)
  assert.equal((await list(a))[0].deleted,true)
  assert.equal(await action(a,"restore",4),200)
  assert.equal((await list(c))[0].deleted,false)
})

test("Una copia completa conserva los datos y descarta sesiones y enlaces",async t=>{
  const {app,call,dir,admin,password}=await setup(t)
  const f=new FormData()
  f.set("issued","2025-08-18")
  f.set("description","Prueba")
  const data="<Factura>"+rand()+"</Factura>"
  f.set("file",new File([data],"prueba.xml"))
  const id=(await call("/api/facturas",{cookie:admin.cookie,body:f})).body.id
  const invite=app.users.invite("socio",true)
  const {dest,count}=snapshot(dir)
  assert.equal(count,1)
  const target=join(dir,"prueba")
  assert.equal(restore(target,dest),1)
  assert.throws(()=>restore(target,dest))
  const other=createApp({dir:target,root:resolve("."),origin})
  try{
    assert.equal(other.users.current(admin.cookie),null)
    assert.equal(other.files.file(id,"xml").data.toString(),data)
    await assert.rejects(other.users.act("activar",{user:"socio",password:rand(),code:getCode(invite)},null,"test"))
    const access=await other.users.act("entrar",{user:"titular",password},null,"test")
    assert.equal(other.users.current(access.cookie).login,"titular")
  }finally{other.close()}
})
test("Caducidad de la sesión y tope de intentos",async t=>{
  const {call,dir,admin,guest}=await setup(t)
  const db=new DatabaseSync(join(dir,"folio.sqlite"))
  db.exec("UPDATE sessions SET last=1 WHERE login='titular'; UPDATE sessions SET expires=1 WHERE login='socio'")
  db.close()
  for(const cookie of [admin.cookie,guest.cookie])assert.equal((await call("/api/facturas",{cookie})).status,401)
  for(let n=0;n<12;n++)assert.equal((await call("/api/activar",{body:{user:"desconocido"}})).status,400)
  assert.equal((await call("/api/activar",{body:{user:"desconocido"}})).status,429)
})
