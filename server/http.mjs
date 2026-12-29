import {DatabaseSync} from "node:sqlite"
import {mkdirSync,readFileSync,existsSync} from "node:fs"
import {join} from "node:path"
import {check,storageKey,accounts} from "./security.mjs"
import {vault} from "./vault.mjs"
import {MAX_PDF,MAX_XML} from "../lib/folio.ts"
const mime={html:"text/html; charset=utf-8",js:"text/javascript",mjs:"text/javascript",css:"text/css",woff2:"font/woff2",svg:"image/svg+xml",webp:"image/webp",txt:"text/plain"}
const head={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","Cross-Origin-Resource-Policy":"same-origin","Permissions-Policy":"camera=(),microphone=(),geolocation=()","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'"}
async function body(req,size,form=false){
  const type=req.headers["content-type"]||""
  check((form?/^multipart\/form-data;\s*boundary=/i:/^application\/json(;|$)/i).test(type),"Formato no compatible.",415)
  check(Number(req.headers["content-length"]||0)<=size,"El archivo es demasiado grande.",413)
  const parts=[]
  let bytes=0
  for await(const chunk of req){
    bytes+=chunk.length
    check(bytes<=size,"Tamaño excesivo.",413)
    parts.push(chunk)
  }
  const b=Buffer.concat(parts)
  try{
    if(form)return await new Response(b,{headers:{"Content-Type":type}}).formData()
    const obj=JSON.parse(b.toString())
    if(obj&&typeof obj==="object"&&!Array.isArray(obj))return obj
  }catch{}
  check(false,"Datos no válidos.")
}
export function createApp({dir,root,origin,access=null,initialNames}){
  const url=new URL(origin)
  const secure=url.protocol==="https:"
  check(url.origin===origin&&(secure||url.hostname==="127.0.0.1"&&url.protocol==="http:"),"Usa un origen HTTPS o local, sin diagonal final.")
  mkdirSync(dir,{recursive:true,mode:0o700})
  const key=storageKey(dir)
  const db=new DatabaseSync(join(dir,"folio.sqlite"))
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=6000; PRAGMA trusted_schema=OFF")
  const users=accounts(db,origin,initialNames),files=vault(db,key)
  async function handle(req,res){
    for(const [k,v] of Object.entries(head))res.setHeader(k,v)
    if(secure)res.setHeader("Strict-Transport-Security","max-age=31536000")
    const json=(data,status=200)=>{
      res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"})
      res.end(JSON.stringify(data))
    }
    try{
      check(req.headers.host===url.host,"Dirección no autorizada.",403)
      const role=access?await access(req.headers):null
      if(access)check(role==="admin"||role==="guest","Acceso denegado.",403)
      const identity=role?users[role]:null
      const u=new URL(req.url,origin)
      check(u.origin===origin,"Dirección no válida.",403)
      if(!u.pathname.startsWith("/api/")){
        const asset=u.pathname==="/"?"index.html":u.pathname.slice(1)
        check(["GET","HEAD"].includes(req.method)&&/^(?:assets\/)?[\w-]+\.(html|css|m?js|woff2|webp|svg|txt)$/.test(asset),"Página no encontrada.",404)
        const source=join(root,"web",asset)
        check(existsSync(source),"Página no encontrada.",404)
        const content=readFileSync(source)
        res.writeHead(200,{"Content-Type":mime[asset.split(".").at(-1)],"Content-Length":content.length})
        return res.end(req.method==="HEAD"?undefined:content)
      }
      check(req.headers["x-folio"]==="1"&&(!req.headers["sec-fetch-site"]||req.headers["sec-fetch-site"]==="same-origin"),"Solicitud no autorizada.",403)
      if(req.method!=="GET"||req.headers.origin)check(req.headers.origin===origin,"El origen no coincide con el portal.",403)
      const session=users.current(req.headers.cookie,identity),action=u.pathname.slice(5)
      if(req.method==="GET"&&action==="sesion")return json({user:session?{...users.describe(session),pending:session.login===users.admin&&files.available()}:null})
      if(req.method==="POST"&&["entrar","activar","cambiar","salir","invitar"].includes(action)){
        const payload=await body(req,4096)
        const ip=identity?"verified/"+identity:secure&&process.env.FOLIO_PROXY==="caddy"?String(req.headers["x-real-ip"]||"proxy"):req.socket.remoteAddress
        const {cookie,...response}=await users.act(action,payload,session,ip,identity)
        if(cookie)res.setHeader("Set-Cookie",cookie)
        return json({ok:true,...response})
      }
      check(session,"Inicia sesión para acceder.",401)
      if(action==="importar"&&req.method==="POST"){
        check(session.login===users.admin,"Solo el administrador puede importar.",403)
        const batch=await body(req,1048576)
        check(users.current(req.headers.cookie,identity)?.login===users.admin,"Vuelve a ingresar.",401)
        return json(await files.importBackup(batch.items),201)
      }
      if(action==="facturas"){
        if(req.method==="GET")return json(files.list())
        if(req.method==="PATCH")return json(files.patch(await body(req,2048)))
        if(req.method==="POST"){
          const form=await body(req,MAX_PDF+MAX_XML+32768,true)
          check(users.current(req.headers.cookie,identity),"Vuelve a ingresar.",401)
          return json(await files.save(form),201)
        }
      }
      if(action==="archivo"&&req.method==="GET"){
        const kind=u.searchParams.get("tipo")||""
        const {data,filename}=files.file(u.searchParams.get("id")||"",kind)
        res.writeHead(200,{"Content-Type":"application/octet-stream","Content-Length":data.length,
          "Content-Disposition":"attachment; filename=\"Factura."+kind+"\"; filename*=UTF-8''"+encodeURIComponent(filename),
          "Content-Security-Policy":"default-src 'none'; sandbox"})
        return res.end(data)
      }
      return json({error:"Ruta no disponible."},404)
    }catch(e){
      if(!res.headersSent)json({error:e.httpStatus?e.message:"No se pudo completar la operación. Vuelve a intentarlo."},e.httpStatus||500)
      else res.destroy()
    }
  }
  return {handle,users,files,close:()=>db.close()}
}
