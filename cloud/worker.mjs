import {Invalid,archive,change,putInvoice,isId} from "./storage.ts"
import {check,digest,decrypt} from "./privacy.mjs"
import {account,describe,session} from "./credentials.mjs"
import {assets} from "folio:assets"

export const headers={
  "Cache-Control":"private, no-store, max-age=0",
  "X-Content-Type-Options":"nosniff",
  "X-Frame-Options":"DENY",
  "Referrer-Policy":"same-origin",
  "Cross-Origin-Resource-Policy":"same-origin",
  "Permissions-Policy":"camera=(),microphone=(),geolocation=()",
  "X-Robots-Tag":"noindex,nofollow,noarchive",
  "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'"
}
export const json=(v,status=200,extra={})=>Response.json(v,{status,headers:{...headers,...extra}})
async function parse(req,multi=false){
  const type=req.headers.get("content-type")||""
  const max=multi?14712832:4096
  check((multi?/^multipart\/form-data;\s*boundary=/i:/^application\/json(;|$)/i).test(type),"Formato de solicitud inválido.",415)
  check(Number(req.headers.get("content-length")||0)<=max,"Tamaño excesivo.",413)
  const parts=[]
  let len=0
  const reader=req.body?.getReader()
  check(reader,"Solicitud incompleta.")
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    len+=value.length
    check(len<=max,"El archivo es demasiado grande.",413)
    parts.push(value)
  }
  try{
    const buf=new Blob(parts)
    if(multi)return await new Response(buf,{headers:{"content-type":type}}).formData()
    const data=JSON.parse(await buf.text())
    if(data&&typeof data==="object"&&!Array.isArray(data))return data
  }catch{}
  check(false,"Contenido no válido.")
}
export function authorize(req,expected){
  const method=req.method
  const site=req.headers.get("sec-fetch-site"),origin=req.headers.get("origin")
  check(req.headers.get("X-Folio")==="1"&&(!site||site==="same-origin"),"Acceso denegado.",403)
  check((method==="GET"&&!origin)||(origin&&origin===expected),"Solicitud no autorizada.",403)
}
async function route(req,env){
  const url=new URL(req.url),path=url.pathname,method=req.method
  if(!path.startsWith("/api/")){
    const key=path==="/"?"/index.html":path
    check(["GET","HEAD"].includes(method)&&Object.hasOwn(assets,key),"Página no encontrada.",404)
    const [mime,content]=assets[key]
    return new Response(method==="HEAD"?null:Uint8Array.from(atob(content),c=>c.charCodeAt(0)),{headers:{...headers,"Content-Type":mime}})
  }
  const action=path.slice(5)
  authorize(req,env.FOLIO_ORIGIN)
  const db=env.DB
  const current=await session(req,db)
  if(method==="GET"&&action==="sesion")return json(await describe(env,current))
  if(method==="POST"&&["activar","entrar","salir","invitar","cambiar"].includes(action)){
    const result=await account(env,req,current,action,await parse(req))
    const {cookie,...data}=result
    return json({ok:true,...data},200,cookie?{"Set-Cookie":cookie}:{})
  }
  check(current,"Inicia sesión para acceder.",401)
  if(action==="facturas"){
    if(method==="GET")return json(await archive(db))
    if(method==="PATCH"){
      await change(db,await parse(req))
      return json({ok:true})
    }
    if(method==="POST"){
      const form=await parse(req,true)
      check(await session(req,db),"Vuelve a iniciar sesión.",401)
      return json({id:await putInvoice(db,env.BUCKET,form,env.FOLIO_MASTER)},201)
    }
  }
  if(action==="archivo"&&method==="GET"){
    const kind=url.searchParams.get("tipo")||"",id=url.searchParams.get("id")||""
    check(isId(id)&&["pdf","xml"].includes(kind),"Selecciona un documento.")
    const a=await db.prepare("SELECT object_key,filename,bytes,digest FROM attachments WHERE invoice=? AND kind=?").bind(id,kind).first()
    check(a,"No se encontró el documento.",404)
    const file=await env.BUCKET.get(a.object_key)
    check(file,"Documento no disponible.",404)
    const original=await decrypt(env.FOLIO_MASTER,a.object_key,await file.arrayBuffer())
    check(original.byteLength===a.bytes&&await digest(original)===a.digest,"No se pudo verificar el archivo.",500)
    return new Response(original,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Length":String(a.bytes),
      "Content-Disposition":"attachment; filename=\"Factura."+kind+"\"; filename*=UTF-8''"+encodeURIComponent(a.filename),
      "Content-Security-Policy":"default-src 'none'; sandbox"}})
  }
  return json({error:"Ruta no disponible."},404)
}
export default {
  async fetch(req,env){
    try{return await route(req,env)}
    catch(e){
      const known=e instanceof Invalid?e.status:e.httpStatus
      return json({error:known?e.message:"No se pudo completar la solicitud. Vuelve a intentarlo."},known||500)
    }
  }
}
