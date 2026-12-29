import {useState,type FormEvent} from "react"
import {Eye,EyeOff,UserRound,KeyRound,LockKeyhole,ShieldCheck,Loader2,Copy,Check,FileLock2,UserRoundPlus,TriangleAlert} from "lucide-react"
import {readBundle} from "@/lib/initial"
import {Dialog} from "./controls"

export type Account={login:string,name:string,pending:boolean,invite:{name:string,login:string}|null,expires:number,idle:number}
export type AccountPanel="change"|"invite"|"import"
let passwordSalt=""
let accountLogin=""
async function forWeb(password:string,user:string){
  const normalize=(s:string)=>s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  const encode=(s:string)=>new TextEncoder().encode(s)
  const key=await crypto.subtle.importKey("raw",encode(password.normalize("NFC")),"PBKDF2",false,["deriveBits"])
  const bytes=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:encode(passwordSalt+"/"+normalize(user))},key,256)
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")
}
export async function auth<T>(action:string,data?:Record<string,string>):Promise<T>{
  if(data?.password&&passwordSalt){
    data={...data}
    if(action!=="entrar"&&([...data.password.normalize("NFC")].length<15||[...data.password].length>128||!data.password.trim()))throw Error("Elige una contraseña de 15 a 128 caracteres.")
    const name=data.user||accountLogin
    data.password=await forWeb(data.password,name)
    if(data.previous)data.previous=await forWeb(data.previous,name)
  }
  const r=await fetch("/api/"+action,{method:data?"POST":"GET",credentials:"same-origin",cache:"no-store",headers:{"X-Folio":"1",...(data?{"Content-Type":"application/json"}:{})},body:data?JSON.stringify(data):undefined})
  if(r.redirected||!r.headers.get("content-type")?.includes("application/json"))throw Error("Vuelve a abrir la página para verificar tu acceso.")
  const result=await r.json()
  if(action==="sesion"){
    passwordSalt=result.salt||""
    accountLogin=result.user?.login||""
  }
  if(!r.ok)throw Error(result.error||"No se pudo completar la operación.")
  if(["entrar","activar","salir","cambiar"].includes(action)&&typeof BroadcastChannel!=="undefined"){
    const bc=new BroadcastChannel("folio-account")
    bc.postMessage("changed")
    bc.close()
  }
  return result
}
function Notice({msg}:{msg:string}){
  return msg?<p role="alert" className="warning"><TriangleAlert size={18}/>{msg}</p>:null
}
function Password({label,id,fresh=false}:{label:string,id:string,fresh?:boolean}){
  const [show,toggle]=useState(false)
  return <div className="field"><label htmlFor={id}>{label}</label><div className="input-icon">
    <LockKeyhole size={18}/><input id={id} name={id} autoComplete={fresh?"new-password":"current-password"} type={show?"text":"password"} minLength={fresh?15:1} maxLength={256} required placeholder={fresh?"Mínimo 15 caracteres":"Tu contraseña"}/>
    <button type="button" className="icon-btn" aria-label={show?"Ocultar contraseña":"Mostrar contraseña"} onClick={()=>toggle(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button>
  </div></div>
}
function values(e:FormEvent<HTMLFormElement>){
  const v=Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string,string>
  if("repeat" in v&&v.password!==v.repeat)throw Error("Las contraseñas no coinciden.")
  delete v.repeat
  return v
}
function Cover(){
  return <div className="cover">
        <div className="brand"><img width={44} height={44} src="/favicon.svg" alt="EC"/>Archivo Fiscal</div>
        <div className="slogan"><span>Tu archivo</span> de facturas.</div>
        <div className="cover-art" aria-hidden>
          <i className="glint g1"/><i className="glint g2"/><i className="glint g3"/><i className="glint g4"/>
          <img src="/archivo.webp" alt=""/>
        </div>
        <div className="secure-label"><ShieldCheck size={19}/>Acceso privado</div>
      </div>
}
export function Install(){
  const [busy,work]=useState(false),[error,warn]=useState("")
  const [bundle,pick]=useState<File>()
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!bundle||busy)return
    work(true);warn("")
    try{
      if(!bundle.size||bundle.size>1500000)throw Error("Revisa el tamaño del archivo de inicio.")
      const r=await fetch("/api/instalar",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/octet-stream","X-Folio":"1"},body:bundle})
      const result=await r.json()
      if(!r.ok||!result.code)throw Error(result.error||"No se pudo iniciar el archivo.")
      location.replace("/#"+new URLSearchParams({activar:result.code,usuario:result.user}).toString())
    }catch(e){warn(e instanceof Error?e.message:"Verifica la conexión.");work(false)}
  }
  return <main className="signin">
    <div className="portal">
      <Cover/>
      <form className="auth-form" onSubmit={submit}>
        <h1>Configura tu archivo</h1>
        <p>Abre el paquete privado de inicio para recuperar las facturas y activar la cuenta del titular.</p>
        <label className="field file-select"><span>Paquete de inicio</span>
          <input type="file" accept=".ec" required disabled={busy} onChange={e=>pick(e.target.files?.[0])}/>
        </label>
        <Notice msg={error}/>
        <button className="primary login-button" disabled={busy||!bundle}>{busy?<><Loader2 className="spinner" size={18}/>Preparando archivo…</>:"Continuar"}</button>
        <div className="session-msg">Selecciona el archivo con extensión .ec. La clave de instalación se configura únicamente en Cloudflare.</div>
      </form>
    </div>
  </main>
}
export function Login({code,user,clear,message}:{code:string,user:string,clear:()=>void,message:string}){
  const [busy,work]=useState(false),[error,warn]=useState(""),[help,toggle]=useState(false)
  const first=!!code
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    warn("");work(true)
    try{
      const fields=values(e)
      await auth(first?"activar":"entrar",{...fields,code})
      location.reload()
    }catch(e){warn(e instanceof Error?e.message:"Revisa tu conexión.");work(false)}
  }
  return <main className="signin">
    <div className="portal">
      <Cover/>
      <form className="auth-form" onSubmit={submit}>
        <h1>{first?"Activa tu cuenta":"Inicia sesión"}</h1>
        <p>{first?"Elige una frase de al menos 15 caracteres que solo tú conozcas.":"Ingresa con tu usuario y contraseña."}</p>
        {!!message&&<div className="session-msg" role="status">{message}</div>}
        <div className="field"><label htmlFor="user">Usuario</label><div className="input-icon"><UserRound size={18}/><input id="user" name="user" required autoComplete="username" maxLength={42} defaultValue={user} readOnly={first} autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="Tu usuario"/></div></div>
        <Password label={first?"Crea tu contraseña":"Contraseña"} id="password" fresh={first}/>
        {first&&<Password label="Confirma tu contraseña" id="repeat" fresh/>}
        <Notice msg={error}/>
        <button className="primary login-button" disabled={busy}>{busy&&<Loader2 className="spinner" size={18}/>}{first?"Activar y entrar":"Entrar al archivo"}</button>
        <button className="link" type="button" onClick={()=>first?clear():toggle(!help)}>{first?"Ya tengo una cuenta":"¿Necesitas ayuda para entrar?"}</button>
        {help&&!first&&<p className="help-login">Si es tu primera vez, abre el enlace de tu invitación privada. Si olvidaste tu contraseña, contacta a quien administra el archivo.</p>}
      </form>
    </div>
  </main>
}
export function MyAccount({mode,close,user}:{mode:AccountPanel,close:()=>void,user:Account}){
  const [busy,working]=useState(false),[error,warn]=useState(""),[link,show]=useState(""),[copied,mark]=useState(false)
  const [bundle,chooseBundle]=useState<File>(),[keyFile,chooseKey]=useState<File>()
  const title=mode==="change"?"Cambiar contraseña":mode==="import"?"Importar facturas":"Invitar a "+user.invite?.name
  async function execute(fn:()=>Promise<void>){
    if(busy)return
    working(true);warn("")
    try{await fn()}catch(e){warn(e instanceof Error?e.message:"No se pudo completar la operación.")}
    finally{working(false)}
  }
  return <Dialog title={title} onClose={close} busy={busy} cls="message-box">
    <div className="dialog-heading"><div className="symbol">{mode==="change"?<KeyRound/>:mode==="invite"?<UserRoundPlus/>:<FileLock2/>}</div><h2>{title}</h2></div>
    {mode==="change"&&<form onSubmit={e=>{
      e.preventDefault()
      void execute(async()=>{
        const body=values(e)
        await auth("cambiar",body)
        window.alert("Actualizaste tu contraseña. Las demás sesiones de tu cuenta se cerraron.")
        location.reload()
      })
    }}>
      <Password id="previous" label="Contraseña actual"/>
      <Password id="password" label="Nueva contraseña" fresh/>
      <Password id="repeat" label="Confirma tu contraseña" fresh/>
      <Notice msg={error}/>
      <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>Cancelar</button><button className="primary" disabled={busy}>Guardar cambios</button></div>
    </form>}
    {mode==="invite"&&<>
      <p>El enlace activa el usuario <strong>{user.invite?.login}</strong> y le permite elegir su contraseña. Solo se puede usar una vez y vence en 24 horas. Cada enlace nuevo invalida el anterior.</p>
      {location.hostname==="127.0.0.1"&&<p className="session-msg">El enlace local funciona únicamente en esta computadora. Para entrar desde otro dispositivo, genera la invitación en el servidor con HTTPS.</p>}
      {link&&<label className="field">Enlace de activación<input aria-label="Enlace de activación" readOnly value={link} onFocus={e=>e.target.select()}/></label>}
      <Notice msg={error}/>
      <div className="dialog-actions"><button className="secondary" onClick={close}>Cerrar</button>
        {link?<button className="primary" onClick={()=>void execute(async()=>{await navigator.clipboard.writeText(link);mark(true)})}>{copied?<Check size={17}/>:<Copy size={17}/>}{copied?"Copiado":"Copiar enlace"}</button>:
        <button className="primary" disabled={busy} onClick={()=>void execute(async()=>{const r=await auth<{link:string}>("invitar",{});show(r.link)})}>Crear enlace</button>}
      </div>
    </>}
    {mode==="import"&&<form onSubmit={e=>{
      e.preventDefault()
      if(!bundle||!keyFile)return
      void execute(async()=>{
        const items=await readBundle(bundle,keyFile)
        const result=await fetch("/api/importar",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"X-Folio":"1","Content-Type":"application/json"},body:JSON.stringify({items})})
        if(!result.headers.get("content-type")?.includes("application/json"))throw Error("Vuelve a iniciar sesión y repite la importación.")
        const response=await result.json()
        if(!result.ok)throw Error(response.error||"No se pudieron importar los documentos.")
        location.reload()
      })
    }}>
      <p>Selecciona los dos archivos de la entrega privada. La llave se usa en este navegador. Las facturas se guardarán en tu instalación.</p>
      <label className="field file-select"><span>Paquete de facturas <small>.folio</small></span>
        <input required type="file" disabled={busy} accept=".folio" onChange={e=>chooseBundle(e.target.files?.[0])}/>
      </label>
      <label className="field file-select"><span>Llave de importación <small>.txt</small></span>
        <input required type="file" disabled={busy} accept=".txt,text/plain" onChange={e=>chooseKey(e.target.files?.[0])}/>
      </label>
      <Notice msg={error}/>
      <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button><button className="primary" disabled={busy||!bundle||!keyFile}>{busy?"Verificando…":"Importar facturas"}</button></div>
    </form>}
  </Dialog>
}
