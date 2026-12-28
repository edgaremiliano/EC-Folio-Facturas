import {randomBytes,createHash,timingSafeEqual,argon2,createCipheriv,createDecipheriv} from 'node:crypto'
import {promisify} from 'node:util'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
export const digest=x=>createHash('sha256').update(x).digest('hex')
const derive=promisify(argon2)
export function check(ok,error,status=400){if(!ok)throw Object.assign(new Error(error),{httpStatus:status})}
export function atomic(db,fn){db.exec("BEGIN IMMEDIATE");try{const val=fn();db.exec("COMMIT");return val}catch(e){db.exec("ROLLBACK");throw e}}
export function storageKey(dir){
  const file=join(dir,"almacen.key")
  if(!existsSync(file)){
    if(existsSync(join(dir,"folio.sqlite")))throw Error("Falta almacen.key. Restaura la llave de esta base de datos.")
    writeFileSync(file,randomBytes(32),{flag:"wx",mode:0o600})
  }
  const key=readFileSync(file)
  check(key.length===32,"La llave del almacén está dañada.")
  return key
}
export function seal(key,bytes,context){
  const iv=randomBytes(12),enc=createCipheriv("aes-256-gcm",key,iv)
  enc.setAAD(Buffer.from(context))
  const cipher=Buffer.concat([enc.update(bytes),enc.final()])
  return Buffer.concat([iv,enc.getAuthTag(),cipher])
}
export function unseal(key,bytes,context){
  const dec=createDecipheriv("aes-256-gcm",key,bytes.subarray(0,12))
  dec.setAAD(Buffer.from(context));dec.setAuthTag(bytes.subarray(12,28))
  return Buffer.concat([dec.update(bytes.subarray(28)),dec.final()])
}
const idle=1800000,limit=28800000
const token=()=>randomBytes(32).toString('base64url')
const normalize=s=>typeof s==="string"?s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''):""
let active=0
async function hash(pw,salt){
  check(active<3,"Espera unos segundos antes de volver a intentarlo.",429)
  active++
  try{return await derive("argon2id",{message:Buffer.from(pw.normalize("NFC")),nonce:salt,memory:65536,passes:3,parallelism:1,tagLength:32})}
  finally{active--}
}
function valid(pw){check(typeof pw==="string"&&[...pw.normalize('NFC')].length>=15&&[...pw].length<=128&&pw.trim(),"Escribe una frase de entre 15 y 128 caracteres.")}
export function accounts(db,origin,initialNames=["Titular","Socio"]){
  const waiting=new Map()
  function throttle(key,max){
    const now=Date.now()
    const item=waiting.get(key)
    if(!item||now>=item.until){
      if(waiting.size>=2000)for(const [k,v] of waiting)if(now>v.until)waiting.delete(k)
      check(waiting.size<2000||waiting.has(key),"Vuelve a intentarlo más tarde.",429)
      waiting.set(key,{count:1,until:now+600000})
      return
    }
    check(++item.count<=max,"Demasiados intentos. Vuelve a probar en 10 minutos.",429)
  }
  const secure=origin.startsWith("https://"),name=secure?"__Host-folio":"folio_local"
  const flags="; Path=/; HttpOnly; SameSite=Strict"+(secure?"; Secure":"")
  db.exec("CREATE TABLE IF NOT EXISTS members(login TEXT PRIMARY KEY,salt BLOB,password BLOB,activation TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,login TEXT NOT NULL REFERENCES members(login),last INTEGER NOT NULL,expires INTEGER NOT NULL)")
  // Los nombres viven en el almacenamiento de esta instalación. La versión 1.0
  // insertaba primero al titular y luego al segundo usuario.
  const {admin,guest,names}=atomic(db,()=>{
    db.exec("CREATE TABLE IF NOT EXISTS profiles(position INTEGER PRIMARY KEY,login TEXT UNIQUE NOT NULL REFERENCES members(login),label TEXT NOT NULL)")
    let people=db.prepare("SELECT login,label FROM profiles ORDER BY position").all()
    if(!people.length){
      const legacy=db.prepare("SELECT login FROM members ORDER BY rowid").all()
      check(legacy.length===0||legacy.length===2,"Revisa la copia de las cuentas.")
      people=legacy.length?legacy.map(({login})=>({login,label:login[0].toUpperCase()+login.slice(1)})):
        initialNames.map(n=>({login:normalize(n),label:n.trim()}))
      check(people.length===2&&people[0].login!==people[1].login&&people.every(p=>/^[a-z][a-z0-9_.-]{1,31}$/.test(p.login)),"Usa dos nombres distintos de 2 a 32 caracteres, sin espacios.")
      for(const [i,p] of people.entries()){
        db.prepare("INSERT OR IGNORE INTO members(login)VALUES(?)").run(p.login)
        db.prepare("INSERT INTO profiles VALUES(?,?,?)").run(i+1,p.login,p.label)
      }
    }
    check(people.length===2,"Se necesitan exactamente dos cuentas.")
    return {admin:people[0].login,guest:people[1].login,names:Object.fromEntries(people.map(p=>[p.login,p.label]))}
  })
  const member=u=>db.prepare("SELECT * FROM members WHERE login=?").get(u)
  function invite(login,reset=false){
    check(Object.hasOwn(names,login),"Revisa el nombre del usuario de Folio.")
    check(!member(login).password||reset,"La cuenta ya está activa.",409)
    const code=token(),expires=Date.now()+86400000
    db.prepare("UPDATE members SET activation=?,expires=? WHERE login=?").run(digest(code),expires,login)
    return {link:origin+"/#activar="+code+"&usuario="+login,expires}
  }
  function start(login){
    const now=Date.now(),sid=token()
    db.prepare("DELETE FROM sessions WHERE last<=? OR expires<=?").run(now-idle,now)
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(digest(sid),login,now,now+limit)
    return name+"="+sid+flags+"; Max-Age="+limit/1000
  }
  function current(cookies="",identity=null){
    const sid=cookies.split(";").map(x=>x.trim()).find(s=>s.startsWith(name+"="))?.split("=")[1]
    if(!sid||!/^[-_a-zA-Z0-9]{43}$/.test(sid))return null
    const row=db.prepare("SELECT * FROM sessions WHERE token=?").get(digest(sid))
    if(!row||(identity&&row.login!==identity)||row.last<=Date.now()-idle||row.expires<=Date.now())return null
    db.prepare("UPDATE sessions SET last=? WHERE token=?").run(Date.now(),row.token)
    return row
  }
  async function act(action,p,session,ip,identity=null){
    if(action==="salir"){
      if(session)db.prepare("DELETE FROM sessions WHERE token=?").run(session.token)
      return {cookie:name+"="+flags+"; Max-Age=0"}
    }
    if(action==="invitar"){
      check(session?.login===admin,"Solo el titular puede generar invitaciones.",403)
      throttle("invite",10);return invite(guest)
    }
    const login=action==="cambiar"?session?.login:normalize(p.user)
    check(!identity||login===identity,"El usuario debe coincidir con el correo verificado.",403)
    const user=Object.hasOwn(names,login)?member(login):null
    throttle('address/'+ip,28);throttle("user/"+(user?login:"?"),12)
    const generic="Revisa el usuario y la contraseña."
    const finish=()=>{db.prepare("DELETE FROM sessions WHERE login=?").run(login);return {cookie:start(login)}}
    if(action==="activar"){
      const id=digest(typeof p.code==="string"?p.code:"")
      check(user?.activation===id&&user.expires>Date.now(),"La invitación venció o ya se usó. Solicita otra.")
      valid(p.password)
      const salt=randomBytes(16),value=await hash(p.password,salt)
      return atomic(db,()=>{
        const out=db.prepare("UPDATE members SET salt=?,password=?,activation=NULL,expires=NULL WHERE login=? AND activation=? AND expires>?").run(salt,value,login,id,Date.now())
        check(out.changes,"La invitación ya no es válida.",409)
        return finish()
      })
    }
    if(action==="cambiar")check(session,"Vuelve a iniciar sesión.",401)
    const pw=action==="cambiar"?p.previous:p.password
    check(typeof pw==="string"&&pw.length<=256,generic,401)
    const result=await hash(pw,user?.salt||randomBytes(16))
    check(user?.password&&timingSafeEqual(result,user.password)&&timingSafeEqual(member(login).password,user.password),generic,401)
    waiting.delete("user/"+login)
    if(action==="entrar")return {cookie:start(login)}
    valid(p.password)
    check(p.password.normalize("NFC")!==pw.normalize("NFC"),"Elige una contraseña diferente.")
    const salt=randomBytes(16),value=await hash(p.password,salt)
    return atomic(db,()=>{
      const result=db.prepare("UPDATE members SET salt=?,password=?,activation=NULL,expires=NULL WHERE login=? AND password=?").run(salt,value,login,user.password)
      check(result.changes,"Vuelve a iniciar sesión.",401)
      return finish()
    })
  }
  return {admin,guest,current,act,invite,member,describe:s=>({name:names[s.login],login:s.login,invite:s.login===admin&&!member(guest).password?{name:names[guest],login:guest}:null,expires:s.expires,idle})}
}
