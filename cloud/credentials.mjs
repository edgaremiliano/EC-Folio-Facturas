import {check,token,digest,verifier} from "./privacy.mjs"
export const normalize=s=>typeof s==="string"?s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""):""
const idle=1800000,life=28800000
const cookie=(value,age=life/1000)=>"__Host-folio="+value+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+age
const generic="Los datos de acceso no coinciden."
const expired="El enlace venció o ya fue utilizado. Solicita una invitación nueva."
export function profiles(env){
  const a=env.FOLIO_NOMBRE_1,b=env.FOLIO_NOMBRE_2
  const admin=normalize(a),guest=normalize(b)
  check(admin!==guest&&[admin,guest].every(k=>/^[a-z][a-z0-9_.-]{1,31}$/.test(k)),"Faltan los perfiles de acceso.",503)
  return {admin,guest,names:{[admin]:a,[guest]:b}}
}
export async function issue(db,login,ttl=86400000){
  const code=token(),expires=Date.now()+ttl
  await db.prepare("INSERT OR REPLACE INTO invites(uid,hash,expires) VALUES(?,?,?)").bind(login,await digest(code),expires).run()
  return {code,expires}
}
async function rate(db,key,max){
  const now=Date.now()
  const result=await db.prepare("INSERT INTO limits(k,hits,until) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET hits=CASE WHEN until<=? THEN 1 ELSE hits+1 END,until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING hits")
    .bind(key,now+600000,now,now).first()
  check(result?.hits<=max,"Demasiados intentos. Inténtalo en diez minutos.",429)
}
export async function session(req,db){
  const id=req.headers.get("cookie")?.match(/(?:^|;\s*)__Host-folio=([0-9a-f]{64})(?:;|$)/)?.[1]
  if(!id)return null
  const hash=await digest(id),now=Date.now()
  const s=await db.prepare("SELECT t.token,t.uid,t.expires,t.revision,t.active FROM tickets t JOIN accounts a ON t.uid=a.id AND t.revision=a.revision WHERE t.token=? AND t.active>? AND t.expires>?").bind(hash,now-idle,now).first()
  if(!s)return null
  if(now-s.active>10000)await db.prepare("UPDATE tickets SET active=? WHERE token=?").bind(now,hash).run()
  return s
}
export async function describe(env,s){
  const {admin,guest,names}=profiles(env)
  const data={salt:env.FOLIO_SALT,user:null}
  if(!s||!Object.hasOwn(names,s.uid))return data
  const invite=s.uid===admin&&!await env.DB.prepare("SELECT 1 FROM accounts WHERE id=?").bind(guest).first()
  data.user={name:names[s.uid],login:s.uid,expires:s.expires,idle,pending:false,invite:invite?{login:guest,name:names[guest]}:null}
  return data
}
export async function account(env,req,s,action,payload){
  const {admin,guest,names}=profiles(env),db=env.DB
  const q=(sql,...args)=>db.prepare(sql).bind(...args)
  if(action==="salir"){
    if(s)await q("DELETE FROM tickets WHERE token=?",s.token).run()
    return {cookie:cookie("",0)}
  }
  if(action==="invitar"){
    check(s?.uid===admin,"Solo el titular puede invitar.",403)
    check(!await q("SELECT 1 FROM accounts WHERE id=?",guest).first(),"La cuenta ya está activa.",409)
    await rate(db,"invite",10)
    const {code,expires}=await issue(db,guest)
    return {link:env.FOLIO_ORIGIN+"/#activar="+code+"&usuario="+guest,expires}
  }
  const login=action==="cambiar"?s?.uid:normalize(payload.user)
  const known=Object.hasOwn(names,login)
  const ip=req.headers.get("cf-connecting-ip")||"proxy"
  await rate(db,"addr:"+await digest(ip+"/"+env.FOLIO_SALT),32)
  await rate(db,"uid:"+(known?login:"unknown"),15)
  check(known,generic,401)
  const row=await q("SELECT * FROM accounts WHERE id=?",login).first()
  const now=Date.now(),sid=token()
  let version=row?.revision||1
  const fresh=payload.password
  check(typeof fresh==="string"&&/^[a-f0-9]{64}$/.test(fresh),generic,401)
  if(action==="activar"){
    check(!row&&typeof payload.code==="string"&&payload.code.length===64,expired,400)
    const code=await digest(payload.code)
    check(await q("SELECT 1 FROM invites WHERE uid=? AND hash=? AND expires>?",login,code,now).first(),expired,400)
    const salt=token(),hash=await verifier(env.FOLIO_PEPPER,salt,fresh)
    const result=await db.batch([
      q("INSERT OR IGNORE INTO accounts (id,proof,salt) SELECT uid,?,? FROM invites WHERE uid=? AND hash=? AND expires>?",hash,salt,login,code,Date.now()),
      q("DELETE FROM invites WHERE uid=? AND hash=?",login,code)
    ])
    check(result[0].meta.changes===1,expired,409)
  }else{
    const pw=action==="cambiar"?payload.previous:fresh
    check(typeof pw==="string"&&/^[a-f0-9]{64}$/.test(pw),generic,401)
    const ok=await verifier(env.FOLIO_PEPPER,row?.salt||token(),pw,row?.proof||token())
    check(row&&ok,generic,401)
    if(action==="cambiar"){
      check(s&&s.revision===row.revision,"Vuelve a iniciar sesión.",401)
      check(fresh!==pw,"Elige una contraseña distinta.")
      const salt=token(),hash=await verifier(env.FOLIO_PEPPER,salt,fresh)
      const result=await q("UPDATE accounts SET proof=?,salt=?,revision=revision+1 WHERE id=? AND revision=?",hash,salt,login,version).run()
      check(result.meta.changes,"Actualiza tu sesión.",409)
      version++
    }
  }
  await db.batch([
    q("DELETE FROM limits WHERE until<=? OR k=?",now,"uid:"+login),
    q("DELETE FROM tickets WHERE expires<=? OR active<=? OR (uid=? AND revision<>?)",now,now-idle,login,version),
    q("INSERT INTO tickets VALUES(?,?,?,?,?)",await digest(sid),login,version,now,now+life)
  ])
  return {cookie:cookie(sid)}
}
