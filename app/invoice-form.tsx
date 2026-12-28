"use client"
import { useRef,useState,type FormEvent,useEffect} from "react"
import { CloudUpload,FilePlus2,X,Loader2,Paperclip,Check,Info } from "lucide-react"
import { type Invoice,humanDate,MAX_DESC,MAX_PDF,MAX_XML,prettySize,validDate } from "@/lib/folio"
import { getFile } from "@/lib/client"
import { pdfText } from "@/lib/pdf"
import { Dialog,badge } from "./controls"

const uuid=/[0-9A-F]{8}-(?:[0-9A-F]{4}-){3}[0-9A-F]{12}/gi
const fileKind=(file:File)=>file.name.split(".").pop()?.toLowerCase()
export function InvoiceForm({existing,onClose,save}:{existing?:Invoice,onClose:()=>void,save:(data:FormData)=>Promise<void>}){
  const [files,choose]=useState<File[]>([])
  const [error,warn]=useState(""),[busy,working]=useState(false),[reading,setReading]=useState(false)
  const [drag,setDrag]=useState(false)
  const [issued,date]=useState(existing?.issued||"")
  const [desc,describe]=useState(existing?.description||"")
  const [hint,hintDate]=useState("")
  const [conflict,flag]=useState("")
  const input=useRef<HTMLInputElement>(null)
  const stored=existing?.files||[]
  const full=stored.length+files.length>=2
  function pick(list:FileList|null) {
    if(!list||!list.length)return
    warn("")
    const next=files.slice()
    for(const file of Array.from(list)) {
      const ext=fileKind(file)
      if(ext!=="pdf"&&ext!=="xml")return warn("Usa archivos con extensión .pdf o .xml.")
      if(!file.size||file.size>(ext==="pdf"?MAX_PDF:MAX_XML))return warn("Revisa el tamaño del archivo. El máximo es de 12 MB para PDF y de 2 MB para XML.")
      if(stored.some(f=>f.kind===ext)||next.some(f=>fileKind(f)===ext))return warn("Solo puedes adjuntar un archivo de cada tipo por factura.")
      next.push(file)
    }
    choose(next)
  }
  useEffect(()=>{
    let ignore=false
    flag("");hintDate("")
    if(!files.length){setReading(false);return}
    setReading(true)
    async function read(){
      const xml=files.find(f=>fileKind(f)==="xml"),pdf=files.find(f=>fileKind(f)==="pdf")
      let found="",id=""
      try {
        if(xml) {
          const txt=await xml.text()
          if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(txt))throw Error("Este XML incluye referencias externas. Usa el XML original de la factura.")
          const doc=new DOMParser().parseFromString(txt,"application/xml")
          if(doc.querySelector("parsererror"))throw Error("El XML está incompleto o dañado.")
          const root=doc.documentElement
          found=(root.getAttribute("Fecha")||root.getAttribute("fecha")||"").slice(0,10)
          id=(doc.getElementsByTagNameNS("*","TimbreFiscalDigital")[0]?.getAttribute("UUID")||"").toUpperCase()
        }
        let text=""
        if(pdf || (xml && id && existing?.files.some(f=>f.kind==="pdf"))){
          try{
            if(pdf)text=await pdfText(new Uint8Array(await pdf.arrayBuffer()))
            else if(existing){
              text=await pdfText(await getFile(existing,existing.files.find(f=>f.kind==="pdf")!))
            }
          }catch{/* PDF can be a scan or protected. A date can be entered manually. */}
        }
        if(pdf && existing?.files.some(f=>f.kind==="xml")){
          const source=new TextDecoder().decode(await getFile(existing,existing.files.find(f=>f.kind==="xml")!))
          id=(source.match(/\bUUID\s*=\s*["']([a-f\d-]{36})["']/i)?.[1]||"").toUpperCase()
        }
        if(id && text){
          const seen:string[]=text.match(uuid)||[]
          if(seen.length&&!seen.includes(id))throw Error("El folio fiscal del XML no coincide con el del PDF. Revisa que sean de la misma factura.")
        }
        if(!found&&text) {
          found=text.match(/(?:FECHA.{0,30}?)?\b(20\d{2}-\d\d-\d\d)(?:T|\b)/)?.[1]||""
          if(!found){
            const match=text.match(/\b(\d\d)\/(\d\d)\/(20\d\d)\b/)
            if(match)found=match[3]+"-"+match[2]+"-"+match[1]
          }
        }
        if(!ignore&&validDate(found)){
          hintDate(found)
          date(last=>last||found)
        }
      }catch(e){if(!ignore)flag(e instanceof Error?e.message:"Revisa los archivos.")}
      finally{if(!ignore)setReading(false)}
    }
    void read()
    return ()=>{ignore=true}
  },[files,existing])
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy||reading||conflict)return
    if(!files.length&&!existing)return warn("Adjunta al menos el PDF o el XML de la factura.")
    if(!validDate(issued)||!desc.trim())return warn("Completa la fecha y la descripción.")
    working(true);warn("")
    const data=new FormData()
    data.append("issued",issued);data.append("description",desc.trim())
    if(existing){data.append("id",existing.id);data.append("revision",String(existing.revision))}
    for(const file of files)data.append("file",file)
    try{await save(data)}catch(e){working(false);warn(e instanceof Error?e.message:"No se pudo guardar. Inténtalo de nuevo.")}
  }
  const missing=stored.some(f=>f.kind==="pdf")||files.some(f=>fileKind(f)==="pdf")?"XML":"PDF"
  const title=existing?"Editar factura":"Subir factura"
  return <Dialog title={title} onClose={onClose} busy={busy} cls="form-dialog">
    <div className="dialog-heading"><div className="symbol"><FilePlus2/></div><h2>{title}</h2></div>
    <form onSubmit={submit}>
      <p className="form-note">{existing?"Puedes corregir los datos y agregar el formato que falte.":"Adjunta el PDF y el XML de la misma factura. También puedes guardar uno y agregar el otro después."}</p>
      <input ref={input} type="file" hidden multiple accept=".pdf,.xml" onChange={e=>{pick(e.target.files);e.target.value=""}}/>
      {!full&&<button disabled={busy} type="button" className={"dropzone"+(drag?" dragging":"")+(stored.length||files.length?" mini":"")} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);pick(e.dataTransfer.files)}}>
        {files.length||stored.length?<><Paperclip size={18}/>Agregar {missing}</>:<><CloudUpload size={29}/><span><b>Selecciona los archivos</b> o arrástralos aquí</span><small>PDF hasta 12 MB · XML hasta 2 MB</small></>}
      </button>}
      {!!(stored.length+files.length)&&<div className="attached">
        {stored.map(f=><div key={f.kind}>{badge(f.kind)}<span title={f.filename}>{f.filename}</span><Check size={18}/></div>)}
        {files.map((file,i)=><div key={i}>{badge(fileKind(file)==="pdf"?"pdf":"xml")}<span title={file.name}>{file.name}</span><small>{prettySize(file.size)}</small><button type="button" className="icon-btn" disabled={busy} aria-label={"Quitar "+file.name} onClick={()=>{choose(files.filter(f=>f!==file));warn("")}}><X size={16}/></button></div>)}
      </div>}
      <label className="field">Fecha de la factura<input type="date" required value={issued} min="1900-01-01" max="2199-12-31" onChange={e=>date(e.target.value)}/></label>
      {reading?<span className="input-hint">Revisando archivos…</span>:hint&&<span className="input-hint">{hint===issued?<><Check size={15}/>Fecha detectada en el archivo</>:<button type="button" className="link" onClick={()=>date(hint)}>Usar la fecha detectada · {humanDate(hint,true)}</button>}</span>}
      <label className="field"><span>Descripción <small>{desc.length}/{MAX_DESC}</small></span>
        <input type="text" value={desc} required placeholder="Ej. Gasolina Magna" maxLength={MAX_DESC} autoComplete="off" onChange={e=>describe(e.target.value)}/>
      </label>
      {(error||conflict)&&<p className="warning" role="alert"><Info size={18}/>{conflict||error}</p>}
      <div className="dialog-actions"><button disabled={busy} type="button" className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={busy||reading||!!conflict}>{busy?<><Loader2 className="spinner" size={18}/>Guardando…</>:existing?"Guardar cambios":"Guardar factura"}</button></div>
    </form>
  </Dialog>
}
