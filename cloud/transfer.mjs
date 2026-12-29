// Formato EC para transportar una instalación inicial. Nunca se sube al repositorio.
import {binary,check,hex,encrypt,decrypt,text} from "./privacy.mjs"
import {profiles} from "./credentials.mjs"

export const configId="ec:instance:v1"
export const maxImport=1_500_000
const pieceSize=512*1024
const prefix=k=>"ec:document:"+k+":"
const installation="EC/instalacion/v1"
const decode=new TextDecoder("utf-8",{fatal:true})
export function base64(bytes){
  if(bytes.toBase64)return bytes.toBase64()
  let data=""
  for(let n=0;n<bytes.length;n+=16384)data+=String.fromCharCode(...bytes.subarray(n,n+16384))
  return btoa(data)
}
export function raw(s){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s)
  const data=atob(s),bytes=new Uint8Array(data.length)
  for(let n=0;n<data.length;n++)bytes[n]=data.charCodeAt(n)
  return bytes
}

export async function keys(secret){
  const source=await crypto.subtle.importKey("raw",binary(secret?.trim()),"HKDF",false,["deriveBits"])
  const derive=async purpose=>hex(await crypto.subtle.deriveBits({
    name:"HKDF",hash:"SHA-256",salt:text("EC/ArchivoFiscal/v1"),info:text(purpose)
  },source,256))
  const [FOLIO_MASTER,FOLIO_PEPPER,FOLIO_SALT,transport]=await Promise.all(
    ["documentos","usuarios","navegador","traslado"].map(derive)
  )
  return {FOLIO_MASTER,FOLIO_PEPPER,FOLIO_SALT,transport}
}
export function names(list){
  const env={FOLIO_NOMBRE_1:list[0],FOLIO_NOMBRE_2:list[1]}
  profiles(env)
  return env
}
export function pieces(db,key,value){
  const writes=[]
  for(let start=0;start<value.length;start+=pieceSize){
    const id=prefix(key)+String(writes.length).padStart(4,"0")
    writes.push(db.prepare("INSERT INTO state (id,value) VALUES (?,?)").bind(id,value.slice(start,start+pieceSize)))
  }
  return writes
}
// Este adaptador guarda los objetos ya cifrados. Las instalaciones con R2 siguen usando su bucket.
export function localBucket(db){
  return {
    async put(key,bytes){
      await db.batch(pieces(db,key,base64(new Uint8Array(bytes))))
    },
    async get(key){
      const start=prefix(key)
      const {results}=await db.prepare("SELECT value FROM state WHERE id>=? AND id<? ORDER BY id").bind(start,start+"~").all()
      return results.length?{arrayBuffer:()=>raw(results.map(row=>row.value).join("")).buffer}:null
    },
    async delete(key){
      const start=prefix(key)
      await db.prepare("DELETE FROM state WHERE id>=? AND id<?").bind(start,start+"~").run()
    }
  }
}
export async function pack(secret,content){
  const {transport}=await keys(secret)
  const bytes=await encrypt(transport,installation,text(JSON.stringify(content)))
  check(bytes.length<=maxImport,"El paquete inicial es demasiado grande.")
  return bytes
}
export async function unpack(transport,bytes){
  check(bytes.byteLength>28&&bytes.byteLength<=maxImport,"Tamaño de paquete inválido.")
  try{
    const result=JSON.parse(decode.decode(await decrypt(transport,installation,bytes)))
    if(result?.version===1&&Array.isArray(result.names)&&result.names.length===2&&Array.isArray(result.invoices)&&result.invoices.length<=25)return result
  }catch{}
  check(false,"El archivo de inicio y la clave de esta instalación no coinciden.",400)
}
