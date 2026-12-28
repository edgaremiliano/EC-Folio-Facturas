import { SaxesParser } from "saxes"
import { MAX_PDF, MAX_XML } from "../lib/folio.ts"

export class Invalid extends Error {
  httpStatus=400
}
function checkXml(bytes:ArrayBuffer) {
  try {
    const txt=new TextDecoder("utf-8",{fatal:true}).decode(bytes)
    if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(txt)) throw Error()
    let root="",depth=0
    const reader=new SaxesParser({xmlns:true})
    reader.on("opentag",node=>{
      if(!depth)root=node.local.toLowerCase()
      if(++depth>80) throw Error()
    })
    reader.on("closetag",()=>{depth--})
    reader.write(txt).close()
    if(!["comprobante","invoice","factura","creditnote","debitnote","documento","invoicedocument","cfdi"].includes(root))throw Error()
  }catch{throw new Invalid("Selecciona un XML de factura válido en UTF-8.")}
}
export async function validate(file:File) {
  const kind=file.name.split(".").pop()?.toLowerCase()
  if (!file.name.includes(".")|| (kind!=="pdf" && kind!=="xml")) throw new Invalid("Solo se admiten archivos PDF y XML.")
  if (!file.size || file.size>(kind==="pdf"?MAX_PDF:MAX_XML)) throw new Invalid("Cada PDF debe pesar hasta 12 MB y cada XML hasta 2 MB. Los archivos no pueden estar vacíos.")
  const bytes=await file.arrayBuffer()
  if(kind==="pdf"){
    const read=new TextDecoder()
    if(!/^%PDF-\d\.\d/.test(read.decode(bytes.slice(0,9))) || !read.decode(bytes.slice(-2048)).includes("%%EOF"))throw new Invalid("El PDF está dañado o incompleto. Revisa el archivo.")
  }else checkXml(bytes)
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("")
  const base=file.name.slice(0,-4).normalize("NFC").replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÑ_ .()-]/g,"_").trim().replace(/^[. ]+/,"").slice(0,144)
  return {kind,bytes,digest,filename:(base||"Factura")+"."+kind}
}
