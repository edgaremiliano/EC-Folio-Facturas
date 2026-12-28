"use client"
import {useState,useEffect,useRef,type ReactNode, type RefObject} from "react"
import {CalendarDays, ChevronLeft, ChevronRight,ChevronDown,X,FileCode2,FileText, Fuel,Pill, BriefcaseBusiness, Utensils,Car, Ticket,Stethoscope,ReceiptText,Plane,House,ShoppingBag, NotebookPen, Phone,Check, type LucideIcon} from "lucide-react"
import {humanDate,months,norm,todayMX,type Kind,type Filter} from "@/lib/folio"

export function Dialog({children,title,onClose,cls="",busy=false}:{children:ReactNode,title:string,onClose:()=>void,cls?:string,busy?:boolean}){
  const el=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const d=el.current
    d?.showModal()
    const old=document.body.style.overflow
    document.body.style.overflow="hidden"
    return ()=>{d?.close();document.body.style.overflow=old}
  },[])
  return <dialog aria-label={title} className={"dialog "+cls} ref={el} onCancel={e=>{e.preventDefault();if(!busy)onClose()}} onMouseDown={e=>{if(!busy&&e.target===el.current)onClose()}}>
    <div className="dialog-in"><button type="button" className="icon-btn close" aria-label="Cerrar" disabled={busy} onClick={onClose}><X size={21}/></button>{children}</div>
  </dialog>
}
export function useOutside(ref:RefObject<HTMLElement|null>,open:boolean,close:()=>void){
  useEffect(()=>{
    if(!open)return
    const click=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))close()}
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();close();ref.current?.querySelector("button")?.focus()}}
    const focus=(e:FocusEvent)=>{if(!ref.current?.contains(e.target as Node))close()}
    document.addEventListener("pointerdown",click)
    window.addEventListener("keydown",key)
    window.addEventListener("focusin",focus)
    return ()=>{document.removeEventListener("pointerdown",click);window.removeEventListener("keydown",key);window.removeEventListener("focusin",focus)}
  },[ref,open,close])
}
export function Menu({label,trigger,children,buttonClass="icon-btn",cls="",alignUp=false}:{label:string,trigger:ReactNode,children:ReactNode,buttonClass?:string,cls?:string,alignUp?:boolean}){
  const [open,toggle]=useState(false),[up,flip]=useState(false)
  const ref=useRef<HTMLDivElement>(null)
  useOutside(ref,open,()=>toggle(false))
  return <div className={"menu "+cls} ref={ref}>
    <button aria-expanded={open} type="button" aria-label={label} title={label} className={buttonClass} onClick={e=>{
      const b=e.currentTarget.getBoundingClientRect()
      flip(alignUp && window.innerHeight-b.bottom<220 && b.top>230)
      toggle(!open)
    }}>{trigger}</button>
    {open&&<div className={"popover menu-items"+(up?" upwards":"")} onClick={e=>{if((e.target as HTMLElement).closest("button,a"))toggle(false)}}>{children}</div>}
  </div>
}
export function badge(kind:Kind){
  return <span className={"file-badge "+kind}>{kind==="pdf"?<FileText/>:<FileCode2/>}{kind.toUpperCase()}</span>
}
const categories:[RegExp,LucideIcon,string][]=[
  [/gasolina regular/,Fuel,"mint"],[/gasolin|diesel|combustible|pemex|gasolinera/,Fuel,"blue"],
  [/medicam|medicin|farmacia|farmac|pastilla|vitamina|antibiot/,Pill,"mint"],
  [/papeleri|libret|lapic|cuaderno|impresio|imprenta/,NotebookPen,"orange"],
  [/oficina|honorario|consultoria/,BriefcaseBusiness,"orange"],
  [/restaura|comida|desayuno|alimento|cena|cafete/,Utensils,"orange"],
  [/viaje|vuelo|avion|hotel|hospedaje/,Plane,"blue"],
  [/estacionam|coche|auto|llanta|refacc|taxi|uber|didi|carro|taller/,Car,"blue"],
  [/peaje|caseta|boleto|ticket/,Ticket,"mint"],
  [/medic|clinic|salud|hospital|laboratorio|doctor|dentista|consulta/,Stethoscope,"mint"],
  [/renta|energia|luz|agua|electric|mantenimien/,House,"orange"],
  [/telefono|celular|internet|telcel/,Phone,"blue"],
  [/supermerc|compra|despensa|sams|costco/,ShoppingBag,"mint"]
]
export function Concept({name}:{name:string}){
  const [,Icon,color]=categories.find(([reg])=>reg.test(norm(name)))||[null,ReceiptText,"purple"]
  return <span className={"concept "+color}><Icon size={23} strokeWidth={1.9}/></span>
}
export function CheckBox({check,mixed=false,label,onChange}:{check:boolean,mixed?:boolean,label:string,onChange:()=>void}){
  return <label className="tick"><input aria-label={label} type="checkbox" checked={check} onChange={onChange} ref={el=>{if(el)el.indeterminate=mixed}}/><span>{mixed?<i/>:check?<Check size={14} strokeWidth={3}/>:null}</span></label>
}
const two=(n:number)=>String(n).padStart(2,"0")
function periodLabel(f:Filter){
  if(!f.from)return "Filtrar por fecha"
  if(f.from===f.to)return humanDate(f.from,true)
  if(f.from.endsWith("-01")&&f.from.slice(0,7)===f.to.slice(0,7)&&Number(f.to.slice(-2))===new Date(+f.from.slice(0,4),+f.from.slice(5,7),0).getDate())return months[+f.from.slice(5,7)-1]+" "+f.from.slice(0,4)
  return humanDate(f.from,true)+" – "+humanDate(f.to,true)
}
export function Calendar({value,onChange,dates}:{value:Filter,onChange:(v:Filter)=>void,dates:string[]}){
  const [open,toggle]=useState(false),[view,setView]=useState(""),[range,setRange]=useState(false),[from,start]=useState(""),[to,end]=useState("")
  const ref=useRef<HTMLDivElement>(null)
  useOutside(ref,open,()=>toggle(false))
  const now=todayMX()
  const [yr,mon]=(view||now).split("-").map(Number)
  const first=(new Date(yr,mon-1,1).getDay()+6)%7,count=new Date(yr,mon,0).getDate()
  const years=[...new Set([...Array.from({length:24},(_,i)=>Number(now.slice(0,4))+2-i),...dates.map(d=>Number(d.slice(0,4))),yr])].sort((a,b)=>b-a)
  const prefix=yr+"-"+two(mon)+"-"
  function move(d:number){
    const date=new Date(yr,mon-1+d,1)
    if(date.getFullYear()>=1900&&date.getFullYear()<=2199)setView(date.getFullYear()+"-"+two(date.getMonth()+1))
  }
  function apply(a:string,b:string){onChange({from:a,to:b});toggle(false)}
  function pick(d:string) {
    if(!range)return apply(d,d)
    if(!from||to){start(d);end("")}
    else{start(d<from?d:from);end(d<from?from:d)}
  }
  return <div ref={ref} className="date-outer">
    <div className={"date-button"+(value.from?" filtered":"")}>
      <button className="date-button-main" aria-expanded={open} aria-label={"Filtrar por fecha"+(value.from?", "+periodLabel(value):"")} onClick={()=>{
        if(!open){setView((value.from||dates[0]||now).slice(0,7));start(value.from);end(value.to);setRange(value.from!==value.to)}
        toggle(!open)
      }}><CalendarDays size={19}/><span>{periodLabel(value)}</span>{!value.from&&<ChevronDown size={16}/>}</button>
      {value.from&&<button className="small-x" aria-label="Quitar filtro de fecha" onClick={()=>apply("","")}><X size={17}/></button>}
    </div>
    {open&&<div className="popover calendar" role="group" aria-label="Selecciona la fecha">
      <div className="period-tabs">{["Día","Rango"].map((t,i)=><button key={i} className={range===!!i?"chosen":""} onClick={()=>{setRange(!!i);start("");end("")}}>{t}</button>)}</div>
      <div className="month-head">
        <button className="icon-btn" aria-label="Mes anterior" onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
        <div className="month-selects">
          <label><select aria-label="Mes" value={mon} onChange={e=>setView(yr+"-"+two(+e.target.value))}>{months.map((m,i)=><option key={m} value={i+1}>{m}</option>)}</select><ChevronDown size={14}/></label>
          <label><select aria-label="Año" value={yr} onChange={e=>setView(e.target.value+"-"+two(mon))}>{years.map(y=><option key={y}>{y}</option>)}</select><ChevronDown size={14}/></label>
        </div>
        <button className="icon-btn" aria-label="Mes siguiente" onClick={()=>move(1)}><ChevronRight size={18}/></button>
      </div>
      <div className="days">{["L","M","M","J","V","S","D"].map((s,i)=><span key={i}>{s}</span>)}
        {Array.from({length:first},(_,i)=><i key={i}/>)}
        {Array.from({length:count},(_,i)=>{
          const date=prefix+two(i+1),selected=date===from||date===to
          return <button key={date} aria-label={humanDate(date)} aria-pressed={selected} className={(selected?"picked":date>from&&date<to?"between":date===now?"today":"")+(dates.includes(date)?" marked":"")} onClick={()=>pick(date)}>{i+1}</button>
        })}
      </div>
      {range&&<div className="range-overview">{from?humanDate(from,true)+" – "+(to?humanDate(to,true):"Elige el fin"):"Elige el inicio y el fin del periodo"}</div>}
      <div className="calendar-actions"><button className="link" onClick={()=>apply(prefix+"01",prefix+count)}>Todo el mes</button>{range?<button className="primary compact" disabled={!from||!to} onClick={()=>apply(from,to)}>Aplicar</button>:<button className="link" onClick={()=>apply(now,now)}>Hoy</button>}</div>
    </div>}
  </div>
}
