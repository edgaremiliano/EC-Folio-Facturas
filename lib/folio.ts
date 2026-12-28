export type Kind = "pdf" | "xml"
export type Attachment = {kind:Kind, filename:string, bytes:number}
export type Invoice = {id:string, description:string, issued:string, favorite:boolean, deleted:boolean, revision:number, files:Attachment[]}
export type Archive = {invoices:Invoice[]}
export type Action = "favorite" | "restore" | "trash"
export type Filter = {from:string,to:string}
export const MAX_PDF = 12 * 1024 * 1024
export const MAX_XML = 2 * 1024 * 1024
export const MAX_DESC = 90
export const months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"]
export function validDate(s:string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)|| s<"1900-01-01"|| s>"2199-12-31") return false
  const d = new Date(s+'T12:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s
}
export function humanDate(date:string, short=false) {
  const [y,m,d]=date.split("-")
  const mes=months[Number(m)-1]
  return short ? d+" "+mes.slice(0,3)+" "+y : d+" de "+mes+" de "+y
}
export function todayMX() {
  const d = new Intl.DateTimeFormat('en-CA',{timeZone:"America/Mexico_City",year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date())
  return ['year','month','day'].map(k=>d.find(p=>p.type===k)?.value).join('-')
}
export function norm(s:string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim()
}
export function matches(item:Invoice, query:string) {
  const [year,month,day]=item.issued.split("-")
  const q = norm(query).replace(/^(?:buscar? +)?facturas?(?: +(?:de|del|por))?(?: +(?:la +)?fecha)? +/,"").replace(/\b(?:del|de)\b/g," ").replace(/\s+/g," ").trim()
  if(!q) return true
  const lookup = norm(item.description)
  if (lookup.includes(q)) return true
  const monthYear=q.match(/^(\d{1,2})[/. -](\d{4})$/)
  if(monthYear)return monthYear[1].padStart(2,"0")===month && monthYear[2]===year
  const m = q.match(/^(\d{1,4})[/. -](\d{1,2})(?:[/. -](\d{2,4}))?$/)
  if(m) {
    const pad=(t:string)=>t.padStart(2,"0")
    if(m[1].length===4) return m[1]===year && pad(m[2])===month && (!m[3] || pad(m[3])===day)
    return pad(m[1])===day && pad(m[2])===month && (!m[3] || year.endsWith(m[3]))
  }
  const named=q.match(/^(\d{1,2}) ([a-z]{3,})(?: (\d{4}))?$/)
  if(named)return named[1].padStart(2,"0")===day && months[Number(month)-1].startsWith(named[2]) && (!named[3]||named[3]===year)
  return q.split(" ").every(t=> /^\d{1,2}$/.test(t) ? t.padStart(2,"0")===day || t.padStart(2,"0")===month || lookup.includes(t) :
    lookup.includes(t)||months[Number(month)-1].startsWith(t)||year===t||item.issued.includes(t))
}
export function prettySize(n:number) {
  return n>1048576 ? (n/1048576).toFixed(1)+" MB" : Math.max(1,Math.round(n/1024))+" KB"
}
export function fileUrl(inv:Invoice,file:Attachment) {
  return "/api/archivo?id="+encodeURIComponent(inv.id)+"&tipo="+file.kind
}
