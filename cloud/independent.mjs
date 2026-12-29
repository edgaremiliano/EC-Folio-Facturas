// Entrada exclusiva del despliegue en la cuenta de Cloudflare del propietario.
import portal,{headers,json,authorize} from "./worker.mjs"
import {check,digest,token} from "./privacy.mjs"
import {profiles} from "./credentials.mjs"
import {keys,names,localBucket,pieces,configId,maxImport,unpack} from "./transfer.mjs"
import {validDate,MAX_DESC} from "../lib/folio.ts"

async function loadBody(req){
  check(req.headers.get("content-type")==="application/octet-stream","Selecciona el paquete de inicio.",415)
  const length=Number(req.headers.get("content-length"))
  check(Number.isSafeInteger(length)&&length>28&&length<=maxImport,"Revisa el tamaño del paquete.",413)
  const bytes=await req.arrayBuffer()
  check(bytes.byteLength===length,"Paquete incompleto.")
  return bytes
}
async function install(req,db,settings,config){
  const bytes=await loadBody(req),hash=await digest(bytes)
  check(!config||config.hash===hash,"Se requiere el paquete original.",403)
  const data=await unpack(settings.transport,bytes)
  const {admin}=profiles(names(data.names))
  const sql=(s,...a)=>db.prepare(s).bind(...a)
  check(!await sql("SELECT 1 FROM accounts WHERE id=?",admin).first(),"El titular ya activó su cuenta.",409)
  const writes=[]
  if(!config){
    const state={names:data.names,hash,fingerprint:await digest(settings.FOLIO_SALT)}
    writes.push(sql("INSERT INTO state (id,value) VALUES (?,?)",configId,JSON.stringify(state)))
    // El paquete se valida por AES-GCM antes de leerlo. Los datos y la invitación se insertan en una única transacción.
    for(const invoice of data.invoices){
      const {issued,description,files}=invoice,id=crypto.randomUUID()
      check(validDate(issued)&&typeof description==="string"&&description.trim()&&description.length<=MAX_DESC&&Array.isArray(files)&&files.length>=1&&files.length<=2,"Revisa las facturas del paquete.")
      writes.push(sql("INSERT INTO invoices (id,issued,description,created) VALUES (?,?,?,?)",id,issued,description,Date.now()))
      for(const f of files){
        check(/^items\/[a-f0-9-]{36}$/.test(f.key)&&["pdf","xml"].includes(f.kind)&&/^[a-f0-9]{64}$/.test(f.digest)&&Number.isSafeInteger(f.bytes)&&f.bytes>0&&typeof f.blob==="string","Adjunto inválido.")
        writes.push(...pieces(db,f.key,f.blob))
        writes.push(sql("INSERT INTO attachments (object_key,invoice,kind,filename,bytes,digest) VALUES (?,?,?,?,?,?)",f.key,id,f.kind,f.filename,f.bytes,f.digest))
      }
    }
  }
  const code=token()
  writes.push(sql("INSERT OR REPLACE INTO invites (uid,hash,expires) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id=?)",admin,await digest(code),Date.now()+900000,admin))
  const result=await db.batch(writes)
  check(result.at(-1).meta.changes===1,"Vuelve a iniciar sesión.",409)
  return json({code,user:admin},201)
}
async function request(req,env){
  const url=new URL(req.url)
  if(!url.pathname.startsWith("/api/")){
    const res=await env.ASSETS.fetch(req)
    const h=new Headers(res.headers)
    for(const [name,value] of Object.entries(headers))h.set(name,value)
    return new Response(res.body,{status:res.status,headers:h})
  }
  check(url.protocol==="https:","El portal requiere HTTPS.",403)
  authorize(req,url.origin)
  const db=env.DB,root=url.pathname
  if(!db||!/^[0-9a-f]{64}$/.test(env.EC_CLAVE?.trim()||""))return json({error:"Falta configurar la base o el secreto EC_CLAVE en Cloudflare."},503)
  const settings=await keys(env.EC_CLAVE)
  const value=await db.prepare("SELECT value FROM state WHERE id=?").bind(configId).first()
  const config=value?JSON.parse(value.value):null
  if(config)check(config.fingerprint===await digest(settings.FOLIO_SALT),"Restaura el secreto original de esta instalación.",503)
  const setup=!config||!await db.prepare("SELECT 1 FROM accounts LIMIT 1").first()
  if(setup&&root==="/api/instalar"&&req.method==="POST")return install(req,db,settings,config)
  if(setup&&root==="/api/sesion"&&req.method==="GET")return json({user:null,salt:settings.FOLIO_SALT,initialize:true})
  check(!setup||(config&&root==="/api/activar"&&req.method==="POST"),"Acceso privado.",401)
  if(root==="/api/instalar")return json({error:"La instalación ya está activa."},409)
  return portal.fetch(req,{DB:db,BUCKET:localBucket(db),...settings,...names(config.names),FOLIO_ORIGIN:url.origin})
}
export default {
  async fetch(req,env){
    try{return await request(req,env)}
    catch(e){return json({error:e.httpStatus?e.message:"No se pudo abrir la instalación. Verifica la configuración de Cloudflare."},e.httpStatus||500)}
  }
}
