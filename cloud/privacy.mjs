export const text=value=>new TextEncoder().encode(value)
export function check(condition,message="Datos inválidos.",status=400){
  if(!condition)throw Object.assign(new Error(message),{httpStatus:status})
}
export const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("")
export const digest=async input=>hex(await crypto.subtle.digest("SHA-256",typeof input==="string"?text(input):input))
export const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
export function binary(s){
  check(typeof s==="string"&&/^[0-9a-f]{64}$/.test(s),"Configuración no disponible.",503)
  return new Uint8Array(s.match(/../g).map(v=>parseInt(v,16)))
}
async function storage(secret){
  return crypto.subtle.importKey("raw",binary(secret),"AES-GCM",false,["encrypt","decrypt"])
}
export async function encrypt(secret,object,original){
  const key=await storage(secret),iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:text(object)},key,original)
  const data=new Uint8Array(body.byteLength+12)
  data.set(iv)
  data.set(new Uint8Array(body),12)
  return data
}
export async function decrypt(secret,object,cipher){
  const body=new Uint8Array(cipher)
  return crypto.subtle.decrypt({name:"AES-GCM",iv:body.subarray(0,12),additionalData:text(object)},await storage(secret),body.subarray(12))
}
export async function verifier(pepper,salt,proof,reference){
  const bytes=await crypto.subtle.importKey("raw",binary(proof),"PBKDF2",false,["deriveBits"])
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:binary(salt),iterations:60000,hash:"SHA-256"},bytes,256)
  const key=await crypto.subtle.importKey("raw",binary(pepper),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])
  if(reference)return crypto.subtle.verify("HMAC",key,binary(reference),bits)
  return hex(await crypto.subtle.sign("HMAC",key,bits))
}
