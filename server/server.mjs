import {accessGate} from "./access.mjs"
import {snapshot,restore} from "./backup.mjs"
import {createServer} from "node:http"
import {homedir} from "node:os"
import {join,resolve} from "node:path"
import {execFile} from "node:child_process"
import {createApp} from "./http.mjs"
process.umask(0o077)
const root=__dirname
const base=process.platform==="win32"&&process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,"Folio"):join(homedir(),".folio")
const dir=process.env.FOLIO_DATOS?resolve(process.env.FOLIO_DATOS):join(base,"datos")
const port=Number(process.env.PORT||3737)
const origin=process.env.FOLIO_ORIGIN||"http://127.0.0.1:"+port
const local=origin==="http://127.0.0.1:"+port
const host=process.env.FOLIO_BIND||"127.0.0.1"
const proxy=process.env.FOLIO_PROXY||""
const access=proxy==="cloudflare"?accessGate(process.env):null
if(access&&(local||host!=="127.0.0.1"||port!==3738))throw Error("Usa el modo de túnel con HTTPS en el puerto local 3738.")
if(local&&port===3738)throw Error("Este puerto está reservado para el túnel privado.")
if(!Number.isInteger(port)||port<1||port>65535)throw Error("El puerto no es válido.")
if(!local&&(!origin.startsWith("https://")||!["caddy","cloudflare"].includes(proxy)))throw Error("Para publicar usa la configuración de HTTPS del manual.")
if(local&&host!=="127.0.0.1")throw Error("En modo local se requiere 127.0.0.1.")
const [option,name]=process.argv.slice(2)
if(option==="respaldar"||option==="restaurar"){
  try{
    if(option==="respaldar"){
      const {dest,count}=snapshot(dir)
      console.log("Respaldo completo · "+count+" adjuntos verificados.\n"+dest)
    }else{
      if(!name)throw Object.assign(Error("Indica la carpeta del respaldo."),{httpStatus:400})
      console.log("Restauración terminada · "+restore(dir,resolve(name))+" adjuntos verificados.")
    }
  }catch(e){console.error(e.httpStatus?e.message:"No se pudo verificar la copia. Comprueba el espacio disponible, la ruta y los permisos.");process.exitCode=1}
}else{
  const initialNames=[process.env.FOLIO_NOMBRE_1||"Titular",process.env.FOLIO_NOMBRE_2||"Socio"]
  const app=createApp({root,dir,origin,access,initialNames})
  if(["activar","recuperar"].includes(option)){
    try{
      const {link}=app.users.invite(name,option==="recuperar")
      console.log("Enlace privado de un solo uso para "+name+". Vence en 24 horas.\n"+link)
    }catch(e){console.error(e.httpStatus?e.message:"Error al crear el enlace.");process.exitCode=1}
    finally{app.close()}
  }else{
    const server=createServer({requestTimeout:60000,headersTimeout:15000,maxHeaderSize:16384},app.handle)
    server.maxConnections=80
    server.on("error",e=>{console.error(e.code==="EADDRINUSE"?"El puerto está ocupado. Revisa si el portal ya está abierto.":"No fue posible iniciar el portal.");app.close();process.exitCode=1})
    server.listen(port,host,()=>{
      console.log("EC | Archivo Fiscal disponible en "+origin)
      let link=origin
      if((local||access)&&!app.users.member(app.users.admin).password){
        link=app.users.invite(app.users.admin).link
        console.log("Primer ingreso del titular. Abre este enlace solo en tu equipo.\n"+link)
      }
      if((local||access)&&option==="--abrir"&&process.platform==="win32"){
        execFile("rundll32.exe",["url.dll,FileProtocolHandler",link],()=>{})
      }
    })
    for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>server.close(()=>{app.close();process.exit(0)}))
  }
}
