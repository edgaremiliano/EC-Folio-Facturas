"use client"
import {useCallback,useEffect,useRef,useState} from "react"
import {FileText, Star, Trash2, ShieldCheck, ChevronDown, Plus, Search, List, LayoutGrid, X, Download, Ellipsis, FilePenLine, RotateCcw, Eye, ArrowDownWideNarrow, ArrowUpNarrowWide, ArrowDownAZ, Check, Info, ChevronLeft, ChevronRight, CircleCheck, CircleAlert, LoaderCircle, LogOut, FolderDown, SearchX, Files, LockKeyhole, RefreshCw, BookOpen,CloudUpload,ArchiveRestore,KeyRound,UserRoundPlus,FileLock2} from "lucide-react"
import {type Invoice, type Archive, type Kind,type Action, type Filter,humanDate,matches} from "@/lib/folio"
import {api, downloadGroup} from "@/lib/client"
import {Calendar,Menu,Dialog,Concept,CheckBox,badge} from "./controls"
import {InvoiceForm} from "./invoice-form"
import {Preview} from "./preview"

type Section="all"|"favorites"|"trash"
type Panel={type:"new"|"help"|"security"|"backup"}|{type:"edit"|"remove",inv:Invoice}|{type:"view",inv:Invoice,kind:Kind}
import {MyAccount, type Account, type AccountPanel} from "./account"
const sections=[
  {id:"all",title:"Facturas",subtitle:"Busca por fecha o descripción y descarga el PDF o el XML.",link:"Facturas",icon:FileText},
  {id:"favorites",title:"Favoritas",subtitle:"Accede rápidamente a las facturas que marcaste con una estrella.",link:"Favoritas",icon:Star},
  {id:"trash",title:"Papelera",subtitle:"Restaura una factura para que vuelva a aparecer en tu archivo.",link:"Papelera",icon:Trash2}
] as const
const orders=["Más recientes","Más antiguas","Descripción A–Z"]
const perPage=10
const clear:Filter={from:"",to:""}

function Banner({current,upload}:{current:Section,upload:()=>void}){
  const section=sections.find(s=>s.id===current)!
  return <section className={"hero "+current}>
    <div className="art" aria-hidden>
      <svg className="wave" viewBox="0 0 900 255" preserveAspectRatio="none" fill="none">
        {Array.from({length:19},(_,i)=><path key={i} d={"M "+(12+i*13)+" 300 C "+(322+i*7)+" "+(220-i*8)+", "+(435+i*4)+" "+(336+i*3)+", "+(610+i*12)+" "+(87-i*4)+" S 850 "+(18+i*8)+" 965 "+(-61+11*i)} stroke="white" strokeWidth="1.15" opacity={.67-i*.017}/>)}
      </svg>
      <div className="hero-graphic">
        <i className="glint g1"/><i className="glint g2"/><i className="glint g3"/><i className="glint g4"/><i className="glint g5"/>
        <img alt="" width={870} height={580} src="/archivo.webp" fetchPriority="high" draggable={false}/>
      </div>
    </div>
    <div className="hero-text"><h1>{section.title}</h1>
      <p>{section.subtitle}</p>
      {current!=="trash"&&<button className="primary upload" onClick={upload}><Plus size={21} strokeWidth={2.35}/>Subir factura</button>}
    </div>
  </section>
}

export default function Dashboard({user,logout}:{user:Account,logout:()=>Promise<void>}){
  const [accountPanel,panel]=useState<AccountPanel|null>(null)
  const [items,setItems]=useState<Invoice[]>([])
  const [ready,setReady]=useState(false),[error,warn]=useState(""),[busy,setBusy]=useState(false)
  const [section,setSection]=useState<Section>("all")
  const [query,search]=useState(""),[period,filter]=useState<Filter>(clear)
  const [view,layout]=useState<"list"|"grid">("list"),[order,sort]=useState(0)
  const [current,go]=useState(1),[marked,mark]=useState<string[]>([])
  const [modal,open]=useState<Panel|null>(null)
  const [notice,tell]=useState<{error:boolean,text:string}|null>(null),[zip,setZip]=useState("")
  const searchBox=useRef<HTMLInputElement>(null)
  const latest=useRef(0)
  const status=useCallback((text:string,error=false)=>tell({text,error}),[])
  const refresh=useCallback(async(silent=false)=>{
    const tag=++latest.current
    if(!silent)warn("")
    try {
      const next=await api<Archive>()
      if(tag!==latest.current)return
      setItems(next.invoices);setReady(true);warn("")
    }catch(e){
      if(tag!==latest.current)return
      const msg=e instanceof Error&&e.message!=="Failed to fetch"?e.message:"Sin conexión al archivo. Revisa tu conexión e inténtalo de nuevo."
      warn(msg)
      setReady(false)
      setItems([])
    }
  },[])
  useEffect(()=>{
    void refresh()
    try {if(localStorage.getItem("folio:view")==="grid")layout("grid")} catch {/* storage disabled */}
    const showAgain=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload()}
    window.addEventListener("pageshow",showAgain)
    return ()=>window.removeEventListener("pageshow",showAgain)
  },[refresh])
  useEffect(()=>{
    function onKey(e:KeyboardEvent){
      if(!modal&&!accountPanel&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){
        e.preventDefault()
        searchBox.current?.focus()
      }
    }
    const check=()=>{if(document.visibilityState==="visible"&&!modal&&!busy)void refresh(true)}
    document.addEventListener("keydown",onKey)
    document.addEventListener("visibilitychange",check)
    return ()=>{document.removeEventListener("keydown",onKey);document.removeEventListener("visibilitychange",check)}
  },[modal,refresh,busy,accountPanel])
  useEffect(()=>{
    if(!notice)return
    const tid=setTimeout(()=>tell(null),notice.error?6500:3500)
    return ()=>clearTimeout(tid)
  },[notice])
  const close=()=>open(null)
  const active=items.filter(i=>!i.deleted)
  const archived=section==="trash"
  const inSection=section==="all"?active:archived?items.filter(i=>i.deleted):active.filter(i=>i.favorite)
  const filtered=!!period.from||!!query.trim()
  const shown=inSection.filter(i=>matches(i,query)&&(!period.from||(i.issued>=period.from&&i.issued<=period.to)))
  if (order===1)shown.sort((a,b)=>a.issued.localeCompare(b.issued))
  if (order===2)shown.sort((a,b)=>a.description.localeCompare(b.description,"es",{sensitivity:"base"}))
  const pages=Math.max(1,Math.ceil(shown.length/perPage))
  const page=Math.min(current,pages)
  const pageRows=shown.slice((page-1)*perPage,page*perPage)
  const selected=shown.filter(i=>marked.includes(i.id))
  const all=pageRows.length>0&&pageRows.every(i=>marked.includes(i.id))
  const some=pageRows.some(i=>marked.includes(i.id))
  const initials=user.name.split(/[\s.]+/).filter(Boolean).slice(0,2).map(s=>s[0]).join("").toUpperCase()
  function toggleAll(){
    const ids=pageRows.map(i=>i.id)
    mark(all?marked.filter(id=>!ids.includes(id)):Array.from(new Set([...marked,...ids])))
  }
  function changeSearch(s:string){search(s);go(1);mark([])}
  function changeSection(s:Section){
    setSection(s);filter(clear);changeSearch("");close();sort(0)
  }
  async function act(action:Action,i:Invoice){
    if(busy)return
    setBusy(true)
    try{
      await api("PATCH",{action,id:i.id,revision:i.revision})
      close()
      mark(list=>list.filter(id=>id!==i.id))
      await refresh(true)
      status(action==="favorite"?i.favorite?"Se quitó de Favoritas":"Se agregó a Favoritas":action==="trash"?"Factura movida a la papelera":"Factura restaurada")
    }catch(e){close();status(e instanceof Error?e.message:"No se pudo actualizar.",true);void refresh(true)}
    finally{setBusy(false)}
  }
  async function save(data:FormData) {
    const edit=data.has("id")
    await api("POST",data)
    if(!edit)changeSection("all")
    else close()
    await refresh(true)
    status(edit?"Cambios guardados":"Factura guardada")
  }
  async function collect(list:Invoice[],backup=false){
    if(zip||!list.length)return
    const size=list.reduce((sum,inv)=>sum+inv.files.reduce((n,f)=>n+f.bytes,0),0)
    if(size>155*1024*1024){status("Para esta cantidad de archivos, descarga por mes o en grupos de hasta 155 MB.",true);return}
    setZip("Preparando descarga…")
    try {await downloadGroup(list,setZip,backup);status("Descarga iniciada")}
    catch(e){status(e instanceof Error?e.message:"No se pudo descargar. Vuelve a intentarlo.",true)}
    finally{setZip("")}
  }
  function preview(inv:Invoice,kind?:Kind){open({type:"view",inv,kind:kind||inv.files[0].kind})}
  function edit(inv:Invoice){open({type:"edit",inv})}
  const navTitle=filtered?"Resultados de búsqueda":section==="all"?"Todas las facturas":archived?"En la papelera":"Facturas favoritas"
  const showNew=()=>open({type:"new"})
  return <>
    <header className="masthead"><div className="frame mast-inner">
      <a className="brand" href="/" onClick={e=>{e.preventDefault();changeSection("all");void refresh()}}><img alt="EC" width={38} height={38} src="/favicon.svg"/>Archivo Fiscal</a>
      <nav aria-label="Archivo">{sections.map(({link,id,icon:Icon})=><button key={id} className={section===id?"active":""} aria-current={section===id?"page":undefined} onClick={()=>changeSection(id)}><Icon size={18}/>{link}</button>)}</nav>
      <div className="account-area">
        <button className="private" aria-label="Información del acceso privado" onClick={()=>open({type:"security"})}><LockKeyhole size={16}/><span>Acceso privado</span></button>
        <div className="separator"/>
        <Menu cls="user-menu" label="Menú de cuenta" buttonClass="user-button" trigger={<><span className="avatar">{initials}</span><ChevronDown size={16}/></>}>
          <div className="user-info"><strong>{user.name}</strong><span>@{user.login}</span></div>
          <button onClick={()=>{void refresh()}}><RefreshCw/>Actualizar archivo</button>
          <button onClick={()=>open({type:"backup"})}><FolderDown/>Descargar respaldo</button>
          <button onClick={()=>open({type:"help"})}><BookOpen/>Cómo usar el archivo</button>
          {user.invite&&<button onClick={()=>panel("invite")}><UserRoundPlus/>Invitar a {user.invite.name}</button>}
          {user.pending&&<button onClick={()=>panel("import")}><FileLock2/>Importar facturas</button>}
          <button onClick={()=>panel("change")}><KeyRound/>Cambiar contraseña</button>
          <button onClick={()=>void logout()}><LogOut/>Cerrar sesión</button>
        </Menu>
      </div>
    </div></header>

    <main className="frame container">
      <Banner current={section} upload={showNew}/>
      {user.pending&&ready&&items.length===0&&<section className="import-bar"><FileLock2 size={21}/><div><strong>¿Ya tienes un paquete de facturas?</strong><span>Importa tus documentos con la llave privada o sube una factura nueva.</span></div><button className="secondary" onClick={()=>panel("import")}>Importar facturas</button></section>}
      <div className="toolbar" role="search">
        <label className="search"><Search size={21}/><input ref={searchBox} type="text" autoComplete="off" value={query} aria-label="Buscar factura por fecha o descripción" placeholder="Buscar factura por fecha o descripción" onChange={e=>changeSearch(e.target.value)}/>
          {query?<button aria-label="Borrar búsqueda" className="icon-btn" onClick={()=>{changeSearch("");searchBox.current?.focus()}}><X size={17}/></button>:<kbd>Ctrl K</kbd>}
        </label>
        <Calendar value={period} dates={inSection.map(i=>i.issued)} onChange={p=>{filter(p);go(1);mark([])}}/>
        <div className="switch" role="group" aria-label="Vista de facturas">
          {(["list","grid"] as const).map(v=><button key={v} aria-label={v==="list"?"Vista de lista":"Vista de cuadrícula"} aria-pressed={view===v} onClick={()=>{layout(v);try{localStorage.setItem("folio:view",v)}catch{/* optional preference */}}}>{v==="list"?<List size={21}/>:<LayoutGrid size={19}/>}</button>)}
        </div>
      </div>
      <section aria-label="Listado de facturas" className="records">
        <div className="section-head">
          {selected.length?<><div className="selection"><button className="icon-btn" aria-label="Quitar selección" onClick={()=>mark([])}><X size={18}/></button>{selected.length} {selected.length===1?"seleccionada":"seleccionadas"}</div>
            <button className="link" disabled={!!zip} onClick={()=>collect(selected)}><Download size={17}/>Descargar</button></>:<>
          <h2 aria-live="polite">{navTitle}{ready&&<span className="count">{shown.length}</span>}</h2>
          {inSection.length>0&&<Menu cls="sort" label="Ordenar facturas" buttonClass="sort-trigger" trigger={<>{order===2?<ArrowDownAZ size={17}/>:order===1?<ArrowUpNarrowWide size={18}/>:<ArrowDownWideNarrow size={18}/>}<span>{orders[order]}</span><ChevronDown size={15}/></>}>
            {orders.map((s,i)=><button key={s} className={i===order?"selected":""} onClick={()=>{sort(i);go(1)}}>{s}{i===order?<Check/>:null}</button>)}
          </Menu>}</>}
        </div>
        {error?<div className="empty surface"><CircleAlert size={34}/><p>{error}</p><button className="secondary" onClick={()=>refresh()}><RefreshCw size={17}/>Reintentar</button></div>:!ready?
          <div className="surface loading"><LoaderCircle className="spinner"/>Cargando facturas…</div>:!shown.length?
          <div className="empty surface">
            <div className="symbol">{filtered?<SearchX/>:section==="favorites"?<Star/>:archived?<Trash2/>:<Files/>}</div>
            <h3>{filtered?"No encontramos facturas":section==="favorites"?"Todavía no tienes favoritas":archived?"La papelera está vacía":"Sube tu primera factura"}</h3>
            <p>{filtered?"Prueba otra fecha o una palabra de la descripción.":section==="favorites"?"Marca una factura con la estrella para verla aquí.":archived?"Aquí aparecerán las facturas que retires del archivo.":"Guarda un PDF, un XML o ambos en el mismo registro."}</p>
            {filtered?<button className="secondary" onClick={()=>{filter(clear);changeSearch("")}}>Limpiar filtros</button>:section!=="all"?<button className="secondary" onClick={()=>changeSection("all")}>Ver facturas</button>:<button className="secondary" onClick={showNew}>Seleccionar archivos</button>}
          </div>:
          <div className={view==="list"?"surface data-list":"grid-list"}>
            {view==="list"&&<div className="data-header row-grid">
              <CheckBox check={all} mixed={!all&&some} label="Seleccionar la página" onChange={toggleAll}/>
              <span>Descripción</span><span>Fecha</span><span>Archivos</span><span>Acciones</span>
            </div>}
            {pageRows.map(inv=>{
              const picked=marked.includes(inv.id)
              const missing=inv.files[0].kind==="pdf"?"XML":"PDF"
              return <article key={inv.id} className={"entry row-grid"+(picked?" picked":"")}>
                <CheckBox check={picked} label={"Seleccionar "+inv.description} onChange={()=>mark(picked?marked.filter(x=>x!==inv.id):[...marked,inv.id])}/>
                <button className="entry-name" title={"Ver "+inv.description} onClick={()=>preview(inv)}><Concept name={inv.description}/><span>{inv.description}</span></button>
                <time dateTime={inv.issued}>{humanDate(inv.issued)}</time>
                <div className="formats">
                  {inv.files.map(a=><button key={a.kind} title={"Ver "+a.kind.toUpperCase()} aria-label={"Abrir "+a.kind.toUpperCase()+" de "+inv.description} onClick={()=>preview(inv,a.kind)}>{badge(a.kind)}</button>)}
                  {inv.files.length===1&&!archived&&<button className="missing" title={"Adjuntar "+missing} aria-label={"Adjuntar "+missing+" a "+inv.description} onClick={()=>edit(inv)}><Plus size={14}/>{missing}</button>}
                </div>
                <div className="row-actions">
                  {archived?<button disabled={busy} className="icon-btn" title="Restaurar factura" aria-label={"Restaurar "+inv.description} onClick={()=>act("restore",inv)}><ArchiveRestore size={20}/></button>:<button className={"icon-btn star"+(inv.favorite?" starred":"")} disabled={busy} title={inv.favorite?"Quitar de Favoritas":"Marcar como favorita"} aria-pressed={inv.favorite} aria-label={"Favorita, "+inv.description} onClick={()=>act("favorite",inv)}><Star size={20}/></button>}
                  <button className="icon-btn download" title={inv.files.length===2?"Descargar PDF y XML en ZIP":"Descargar "+inv.files[0].kind.toUpperCase()} aria-label={"Descargar "+inv.description} disabled={!!zip} onClick={()=>collect([inv])}><Download size={20}/></button>
                  <Menu alignUp cls="more" label={"Más opciones de "+inv.description} trigger={<Ellipsis size={21}/>}>
                    <button onClick={()=>preview(inv)}><Eye/>Vista previa</button>
                    {!archived&&<button onClick={()=>edit(inv)}><FilePenLine/>Editar factura</button>}
                    {inv.files.length===1&&!archived&&<button onClick={()=>edit(inv)}><Plus/>Adjuntar {missing}</button>}
                    {archived?<button onClick={()=>act("restore",inv)}><RotateCcw/>Restaurar</button>:<button className="danger-text" onClick={()=>open({type:"remove",inv})}><Trash2/>Mover a la papelera</button>}
                  </Menu>
                </div>
              </article>
            })}
          </div>}
        {ready&&!!shown.length&&<div className="below">
          <span>{pages>1?((page-1)*perPage+1)+"–"+Math.min(page*perPage,shown.length)+" de "+shown.length+" facturas":shown.length+(shown.length===1?" factura":" facturas")}</span>
          {pages>1&&<div className="pagination">
            <button className="icon-btn" aria-label="Página anterior" disabled={page<=1} onClick={()=>go(page-1)}><ChevronLeft size={17}/></button>
            {page} de {pages}
            <button className="icon-btn" aria-label="Página siguiente" disabled={page>=pages} onClick={()=>go(page+1)}><ChevronRight size={17}/></button>
          </div>}
          <button className="link" disabled={!!zip} onClick={()=>collect(shown,true)}><FolderDown size={17}/>{filtered?"Descargar resultados":"Descargar todo"}</button>
        </div>}
      </section>
    </main>
    {accountPanel&&<MyAccount user={user} mode={accountPanel} close={()=>panel(null)}/>}
    {(zip||notice)&&<div className={"toast"+(notice?.error&&!zip?" problem":"")} role="status">{zip?<LoaderCircle className="spinner" size={20}/>:notice?.error?<CircleAlert size={20}/>:<CircleCheck size={20}/>}<span>{zip||notice?.text}</span>{!zip&&<button className="icon-btn" onClick={()=>tell(null)} aria-label="Descartar"><X size={16}/></button>}</div>}
    {modal&&(modal.type==="edit"||modal.type==="new")&&<InvoiceForm existing={modal.type==="edit"?modal.inv:undefined} save={save} onClose={close}/>}
    {modal?.type==="view"&&<Preview invoice={modal.inv} initial={modal.kind} onClose={close} edit={()=>edit(modal.inv)}/>}
    {modal?.type==="remove"&&<Dialog title="Mover a la papelera" onClose={close} busy={busy} cls="message-box">
      <div className="symbol red"><Trash2/></div><h2>¿Mover a la papelera?</h2><p><strong>{modal.inv.description}</strong> del {humanDate(modal.inv.issued)} se retirará del archivo. Puedes restaurarla con sus adjuntos desde la papelera.</p>
      <div className="dialog-actions"><button disabled={busy} className="secondary" onClick={close}>Cancelar</button><button className="primary red" disabled={busy} onClick={()=>act("trash",modal.inv)}>Mover a la papelera</button></div>
    </Dialog>}
    {modal?.type==="security"&&<Dialog title="Acceso privado" onClose={close} cls="message-box">
      <div className="symbol"><ShieldCheck/></div><h2>Acceso privado</h2>
      <p>Solo las cuentas autorizadas pueden abrir el archivo y descargar documentos. La dirección de inicio pide tu contraseña. Los enlaces de activación son personales.</p>
      <p>Los archivos descargados se guardan en tu dispositivo. Si usas un equipo compartido, cierra tu sesión al terminar.</p>
      <div className="dialog-actions"><button className="primary" onClick={close}>Entendido</button></div>
    </Dialog>}
    {modal?.type==="help"&&<Dialog title="Cómo usar el archivo" onClose={close} cls="message-box">
      <h2>Cómo usar el archivo</h2>
      <div className="help-line"><CloudUpload/><p>Sube el PDF y el XML juntos. Si falta uno, agrégalo después desde <strong>Editar factura</strong>.</p></div>
      <div className="help-line"><Search/><p>Busca por descripción, día o mes. Por ejemplo, escribe «gasolina», «05/03/2026» o «marzo 2026».</p></div>
      <div className="help-line"><FileText/><p>Abre un formato para consultarlo o descargarlo por separado. El botón de descarga de la fila reúne ambos archivos en un ZIP.</p></div>
      <div className="help-line"><Info/><p>La papelera conserva las facturas hasta que las restaures. Usa <strong>Descargar respaldo</strong> para guardar otra copia de tu archivo activo.</p></div>
      <div className="dialog-actions"><button className="primary" onClick={close}>Entendido</button></div>
    </Dialog>}
    {modal?.type==="backup"&&<Dialog title="Descargar respaldo" onClose={close} cls="message-box">
      <div className="symbol"><FolderDown/></div><h2>Descargar respaldo</h2>
      {active.length?<><p>El ZIP contendrá los originales de {active.length} {active.length===1?"factura activa":"facturas activas"} y un índice de fechas y descripciones. Las facturas en la papelera se excluyen.</p><p>Guarda la copia en un lugar privado. El archivo ZIP se descarga sin contraseña.</p></>:<p>No hay facturas activas disponibles para respaldar.</p>}
      <div className="dialog-actions"><button className="secondary" onClick={close}>Cerrar</button>{!!active.length&&<button className="primary" onClick={()=>{close();void collect(active,true)}}><Download size={17}/>Descargar ZIP</button>}</div>
    </Dialog>}
  </>
}
