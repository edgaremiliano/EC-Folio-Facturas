import {createRoot} from "react-dom/client"
import {useState,useEffect} from "react"
import {LoaderCircle} from "lucide-react"
import Dashboard from "./dashboard"
import {Install,Login,auth,type Account} from "./account"
import "@fontsource-variable/dm-sans/index.css"
import "./globals.css"
import "./portal.css"

window.addEventListener("hashchange",()=>{
  if(new URLSearchParams(location.hash.slice(1)).has("activar"))location.reload()
})
const initial=new URLSearchParams(location.hash.slice(1))
const token=initial.get("activar")||"",login=initial.get("usuario")||""
if(location.hash||location.search)history.replaceState(null,"",location.pathname)
function App(){
  const [user,save]=useState<Account|null>(null),[busy,work]=useState(true),[error,problem]=useState(""),[install,boot]=useState(false)
  const [invite,show]=useState(!!token),[message,tell]=useState("")
  async function load(){
    work(true);problem("")
    try{
      const data=await auth<{user:Account|null,initialize?:boolean}>("sesion")
      save(data.user)
      boot(!!data.initialize)
    }catch(e){problem(e instanceof Error&&e.message.includes("Cloudflare")?e.message:"No se pudo abrir el archivo. Verifica la conexión y vuelve a ingresar.")}
    finally{work(false)}
  }
  useEffect(()=>{
    void load()
    const onExpire=()=>{save(null);tell("Tu sesión terminó. Ingresa nuevamente.")}
    const onReload=(e:PageTransitionEvent)=>{if(e.persisted)location.reload()}
    const changes=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("folio-account"):null
    if(changes)changes.onmessage=()=>location.reload()
    window.addEventListener("folio-expired",onExpire)
    window.addEventListener("pageshow",onReload)
    return ()=>{changes?.close();window.removeEventListener("folio-expired",onExpire);window.removeEventListener("pageshow",onReload)}
  },[])
  useEffect(()=>{
    if(!user||invite)return
    let last=Date.now()
    const fresh=()=>{last=Date.now()}
    const check=()=>{if(Date.now()-last>=user.idle||Date.now()>=user.expires){save(null);tell("Tu sesión terminó. Vuelve a entrar.")}}
    const timer=window.setInterval(check,10000)
    window.addEventListener("folio-data",fresh)
    document.addEventListener("visibilitychange",check)
    return ()=>{window.removeEventListener("folio-data",fresh);document.removeEventListener("visibilitychange",check);window.clearInterval(timer)}
  },[user,invite])
  if(error)return <main className="access"><h1>EC | Archivo Fiscal</h1><p>{error}</p><button className="primary" onClick={()=>location.reload()}>Reintentar</button></main>
  if(busy)return <div className="access"><LoaderCircle className="spinner"/></div>
  if(install&&!invite)return <Install/>
  if(!user||invite)return <Login key={String(invite)} code={invite?token:""} user={invite?login:""} clear={()=>show(false)} message={message}/>
  return <Dashboard user={user} logout={async()=>{
    try{await auth("salir",{});location.reload()}
    catch{window.alert("No se pudo cerrar la sesión. Revisa la conexión e inténtalo de nuevo.")}
  }}/>
}
createRoot(document.getElementById("root")!).render(<App/>)
