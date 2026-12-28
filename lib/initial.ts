/** Importa el paquete privado de la edición de escritorio. La llave se queda en el navegador. */
export async function readBundle(bundle:File,keyFile:File) {
  if(bundle.size>1048576||bundle.size<29||keyFile.size>256)throw Error("Selecciona el paquete de facturas y su llave original.")
  const value=(await keyFile.text()).trim()
  if(!/^FOLIO1-[A-Za-z0-9_-]{43}$/.test(value))throw Error("Selecciona la llave de importación en formato TXT.")
  const raw=Uint8Array.from(atob(value.slice(7).replaceAll("-","+").replaceAll("_","/")+"="),c=>c.charCodeAt(0))
  try{
    const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"])
    const data=new Uint8Array(await bundle.arrayBuffer())
    const bytes=new Uint8Array(data.length-12)
    bytes.set(data.subarray(28))
    bytes.set(data.subarray(12,28),data.length-28)
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.subarray(0,12),additionalData:new TextEncoder().encode("FOLIO/import/v1"),tagLength:128},key,bytes)
    const parsed=JSON.parse(new TextDecoder().decode(plain))
    if(!Array.isArray(parsed)||parsed.length!==3)throw Error()
    return parsed
  }catch{throw Error("El paquete y la llave no coinciden o están dañados. Revisa ambos archivos.")}
  finally{raw.fill(0)}
}
