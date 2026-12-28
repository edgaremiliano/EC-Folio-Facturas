import {randomBytes,createHash} from "node:crypto"
const [origin,uid]=process.argv.slice(2)
if(!origin||new URL(origin).origin!==origin||!origin.startsWith("https://")||!/^[a-z][a-z0-9_.-]{1,31}$/.test(uid||"")){
  console.error("Indica el origen HTTPS y el usuario en minúsculas.")
  process.exit(1)
}
const code=randomBytes(32).toString("hex")
const hash=createHash("sha256").update(code).digest("hex")
console.log("Ejecuta en la base de esa instalación desde una consola privada.")
console.log("INSERT OR REPLACE INTO invites(uid,hash,expires) SELECT '"+uid+"','"+hash+"',"+(Date.now()+86400000)+" WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id='"+uid+"');")
console.log("Abre este enlace una sola vez en menos de 24 horas.")
console.log(origin+"/#activar="+code+"&usuario="+uid)
