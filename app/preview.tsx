"use client"
import {type PDFDocumentProxy} from "pdfjs-dist"
import { useEffect,useRef,useState } from "react"
import { Download,LoaderCircle,ChevronLeft,ChevronRight,FileWarning,Plus,Minus,Paperclip } from "lucide-react"
import { type Invoice,type Kind,prettySize,humanDate } from "@/lib/folio"
import {downloadOne,getFile} from "@/lib/client"
import {startPdf} from "@/lib/pdf"
import { Dialog,badge,Concept } from "./controls"

function PdfView({document:pdf,onError}:{document:PDFDocumentProxy,onError:()=>void}){
  const [page,num]=useState(1),[scale,zoom]=useState(1),[ready,loaded]=useState(false)
  const ref=useRef<HTMLCanvasElement>(null),scroller=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    let stop=false,cancel:(()=>void)|undefined
    loaded(false)
    pdf.getPage(page).then(async p=>{
      if(stop||!ref.current)return
      const canvas=ref.current
      const v=p.getViewport({scale:1})
      const vp=p.getViewport({scale:Math.min(1800/v.width,2500/v.height,3)})
      canvas.height=Math.floor(vp.height)
      canvas.width=Math.floor(vp.width)
      const task=p.render({canvas,viewport:vp})
      cancel=()=>task.cancel()
      await task.promise
      if(!stop){loaded(true);scroller.current?.scrollTo(0,0)}
    }).catch(()=>{if(!stop)onError()})
    return ()=>{stop=true;cancel?.()}
  },[pdf,page,onError])
  return <>
    <div className="doc-tools">
      <div><button aria-label="Página anterior" className="icon-btn" disabled={page===1} onClick={()=>num(page-1)}><ChevronLeft size={19}/></button>{page} de {pdf.numPages}<button aria-label="Página siguiente" className="icon-btn" disabled={page===pdf.numPages} onClick={()=>num(page+1)}><ChevronRight size={19}/></button></div>
      <div><button aria-label="Reducir" className="icon-btn" disabled={scale<=.5} onClick={()=>zoom(scale-.25)}><Minus size={17}/></button>{Math.round(scale*100)} %<button aria-label="Ampliar" className="icon-btn" disabled={scale>=3} onClick={()=>zoom(scale+.25)}><Plus size={17}/></button></div>
    </div>
    <div className="document-scroll" ref={scroller}>
      {!ready&&<div className="loading"><LoaderCircle className="spinner"/> Cargando página…</div>}
      <canvas aria-label={"Página "+page} ref={ref} style={{width:scale*100+"%",visibility:ready?"visible":"hidden"}}/>
    </div>
  </>
}
function PreviewBody({invoice,kind}:{invoice:Invoice,kind:Kind}){
  const [error,setError]=useState(false),[pdf,show]=useState<PDFDocumentProxy>(),[xml,read]=useState("")
  useEffect(()=>{
    let live=true,clear:(()=>void)|undefined
    const controller=new AbortController()
    async function load(){
      try{
        const data=await getFile(invoice,invoice.files.find(f=>f.kind===kind)!,controller.signal)
        if(!live)return
        if(kind==="xml"){
          const txt=new TextDecoder().decode(data)
          read(txt.replace(/></g,">\n<"))
        }else{
          const task=await startPdf(data)
          if(!live){void task.destroy();return}
          clear=()=>{void task.destroy()}
          const doc=await task.promise
          if(live)show(doc)
        }
      }catch{if(live)setError(true)}
    }
    void load()
    return()=>{live=false;controller.abort();clear?.()}
  },[invoice,kind])
  if(error)return <div className="empty preview-error"><FileWarning size={34}/><h3>Vista previa no disponible</h3><p>Descarga el original para abrirlo en tu dispositivo.</p></div>
  if(xml)return <pre className="xml-text">{xml}</pre>
  if(pdf)return <PdfView document={pdf} onError={()=>setError(true)}/>
  return <div className="loading"><LoaderCircle className="spinner"/> Abriendo documento…</div>
}
export function Preview({invoice,initial,onClose,edit}:{invoice:Invoice,initial:Kind,onClose:()=>void,edit:()=>void}){
  const [kind,change]=useState<Kind>(initial),[busy,working]=useState(false),[error,warn]=useState("")
  const f=invoice.files.find(f=>f.kind===kind)!
  async function save(){
    warn("");working(true)
    try{await downloadOne(invoice,f)}catch(e){warn(e instanceof Error?e.message:"Error de descarga")}
    finally{working(false)}
  }
  return <Dialog title={"Vista previa de "+invoice.description} onClose={onClose} cls="viewer">
    <div className="dialog-heading"><Concept name={invoice.description}/><div className="viewer-title"><h2>{invoice.description}</h2><p>{humanDate(invoice.issued)}</p></div></div>
    <div className="preview-tabs">
      <div>{invoice.files.map(a=><button className={kind===a.kind?"active":""} key={a.kind} onClick={()=>{change(a.kind);warn("")}}>{badge(a.kind)}</button>)}
      {invoice.files.length===1&&!invoice.deleted&&<button className="link add-file" onClick={edit}><Paperclip size={16}/>Agregar {kind==="pdf"?"XML":"PDF"}</button>}</div>
      <button className="primary compact" onClick={save} disabled={busy}><Download size={17}/><span>Descargar </span>{kind.toUpperCase()}</button>
    </div>
    <div className="viewer-box"><PreviewBody key={kind} invoice={invoice} kind={kind}/></div>
    <div className="filename"><span title={f.filename}>{f.filename}</span><span>{prettySize(f.bytes)}</span></div>
    {error&&<div role="alert" className="warning">{error}</div>}
  </Dialog>
}
