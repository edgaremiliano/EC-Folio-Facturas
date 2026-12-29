import {fileUrl, type Attachment,type Invoice} from "./folio"
function activity(res:Response){
  if(res.status===401)window.dispatchEvent(new Event("folio-expired"))
  else if(res.ok)window.dispatchEvent(new Event("folio-data"))
}
export async function api<T>(method="GET",data?:Record<string,unknown>|FormData):Promise<T>{
  const headers:Record<string,string>={"X-Folio":"1"}
  if (data&&!(data instanceof FormData)) headers["Content-Type"]="application/json"
  const response=await fetch("/api/facturas",{headers,method,cache:"no-store",body:data instanceof FormData? data : data ? JSON.stringify(data):undefined})
  activity(response)
  if (!response.headers.get("Content-Type")?.includes("application/json")) throw Error("Actualiza la página para volver a iniciar sesión.")
  const res=await response.json() as T & {error?:string}
  if(!response.ok) throw Error(res.error||"No se pudo completar la solicitud.")
  return res
}
export async function getFile(inv:Invoice,file:Attachment,signal?:AbortSignal){
  const response=await fetch(fileUrl(inv,file),{cache:"no-store",headers:{"X-Folio":"1"},signal})
  activity(response)
  if(!response.ok||response.headers.get("content-type")?.includes("text/html"))throw Error("No se pudo recuperar el archivo. Actualiza la página y vuelve a intentarlo.")
  const bytes=await response.arrayBuffer()
  if(bytes.byteLength!==file.bytes)throw Error("La descarga está incompleta. Inténtalo otra vez.")
  return new Uint8Array(bytes)
}
function save(blob:Blob,name:string){
  const a=document.createElement('a'), url=URL.createObjectURL(blob)
  a.href=url
  a.download=name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export async function downloadOne(inv:Invoice,file:Attachment) {
  const bytes=await getFile(inv,file)
  save(new Blob([bytes],{type:"application/octet-stream"}),file.filename)
}
export async function downloadGroup(items:Invoice[],progress:(s:string)=>void,backup=false) {
  if(!items.length)return
  if(items.length===1&&items[0].files.length===1&&!backup)return downloadOne(items[0],items[0].files[0])
  const {zipSync,strToU8}=await import("fflate")
  const name=(i:Invoice)=>i.issued+" "+i.description.replace(/[^a-zA-Z0-9 áéíóúüñÁÉÍÓÚÑ._-]/g,"").slice(0,55).trim()
  const files:Record<string,Uint8Array>={}
  const index=[]
  for(const [n,inv] of items.entries()){
    progress("Preparando "+(n+1)+" de "+items.length)
    const dir=items.length===1&&!backup?"":String(n+1).padStart(3,"0")+" "+name(inv)+"/"
    for (const f of inv.files) files[dir+f.filename]=await getFile(inv,f)
    index.push({fecha:inv.issued,descripcion:inv.description,archivos:inv.files.map(f=>dir+f.filename)})
  }
  if(backup||items.length>1) files["indice.json"]=strToU8(JSON.stringify(index,null,2))
  const zip=zipSync(files,{level:0})
  save(new Blob([zip as Uint8Array<ArrayBuffer>],{type:"application/zip"}),(items.length===1?name(items[0]):"EC - Archivo Fiscal")+".zip")
}
