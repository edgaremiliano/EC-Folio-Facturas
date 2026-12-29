import {readFileSync,writeFileSync,mkdirSync} from "node:fs"
import {resolve} from "node:path"
import {validate} from "../server/validate.ts"
import {validDate,MAX_DESC} from "../lib/folio.ts"
import {keys,pack,names,base64} from "../cloud/transfer.mjs"
import {encrypt,token,check} from "../cloud/privacy.mjs"

export async function prepare(secret,profiles,invoices){
  names(profiles)
  const {FOLIO_MASTER}=await keys(secret)
  const list=[],seen=new Set()
  for(const item of invoices){
    const files=[]
    check(validDate(item.issued)&&item.description?.trim()&&item.description.length<=MAX_DESC,"Fecha o descripción inválida.")
    for(const f of item.files){
      const a=await validate(f),key="items/"+crypto.randomUUID()
      check(!seen.has(a.digest)&&!files.some(o=>o.kind===a.kind),"Hay un archivo o formato repetido.")
      seen.add(a.digest)
      const blob=base64(await encrypt(FOLIO_MASTER,key,a.bytes))
      files.push({key,kind:a.kind,filename:a.filename,bytes:a.bytes.byteLength,digest:a.digest,blob})
    }
    check(files.length>=1&&files.length<=2,"Faltan adjuntos.")
    list.push({issued:item.issued,description:item.description,files})
  }
  return pack(secret,{version:1,names:profiles,invoices:list})
}
if(import.meta.main){
  process.umask(0o077)
  const [source,directory]=process.argv.slice(2)
  if(!directory||!source)throw Error("Indica el manifiesto privado y una carpeta de salida fuera del proyecto.")
  const {profiles,invoices}=JSON.parse(readFileSync(source,"utf8"))
  const secret=token()
  const input=invoices.map(i=>({...i,files:i.files.map(f=>new File([readFileSync(f.path)],f.filename))}))
  const bundle=await prepare(secret,profiles,input)
  mkdirSync(directory,{recursive:true,mode:0o700})
  writeFileSync(resolve(directory,"EC-Clave.txt"),secret+"\n",{flag:"wx",mode:0o600})
  writeFileSync(resolve(directory,"EC-Inicio.ec"),bundle,{flag:"wx",mode:0o600})
}
