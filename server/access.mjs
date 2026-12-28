import { createRemoteJWKSet, jwtVerify } from "jose"
import { check } from "./security.mjs"

export function accessGate(config, keySource) {
  const team=String(config.FOLIO_EQUIPO||"").trim().toLowerCase()
  const audience=String(config.FOLIO_AUD||"").trim()
  const normalize=value=>typeof value==="string"?value.trim().toLowerCase():""
  const users=new Map([[normalize(config.FOLIO_CORREO_1),"admin"],[normalize(config.FOLIO_CORREO_2),"guest"]])
  check(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(team)&&/^[0-9a-f]{64}$/i.test(audience),"Revisa el nombre de equipo y el AUD de Cloudflare Access.")
  check(users.size===2&&[...users.keys()].every(email=>/^[^\s*@,]+@[^\s*@,]+\.[^\s*@,]+$/.test(email)),"Indica dos correos diferentes para Cloudflare Access.")
  const issuer="https://"+team+".cloudflareaccess.com"
  const keys=keySource??createRemoteJWKSet(new URL(issuer+"/cdn-cgi/access/certs"),{timeoutDuration:5000})
  return async function identify(headers){
    const token=headers["cf-access-jwt-assertion"]
    check(typeof token==="string"&&token.length>0,"Inicia sesión en Cloudflare Access.",403)
    try{
      const {payload}=await jwtVerify(token,keys,{issuer,audience,algorithms:["RS256"],requiredClaims:["exp","email","iss","aud"]})
      const login=users.get(normalize(payload.email))
      if(login)return login
    }catch{/* Never include identity tokens in a response or log. */}
    check(false,"No se pudo verificar el acceso. Vuelve a entrar con un correo autorizado.",403)
  }
}
