import {DatabaseSync} from "node:sqlite"
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,existsSync,rmSync,copyFileSync,constants} from "node:fs"
import {join} from "node:path"
import {check,digest,unseal} from "./security.mjs"

const data="folio.sqlite",secret="almacen.key"
function verify(db,key){
  check(key.length===32&&db.prepare("SELECT value FROM control WHERE name='storage'").get()?.value===digest(key),"La llave no corresponde al archivo.")
  check(db.prepare("PRAGMA integrity_check").get().integrity_check==="ok","Base de datos dañada.")
  check(!db.prepare("PRAGMA foreign_key_check").get(),"La base contiene registros incompletos.")
  let count=0
  for(const f of db.prepare("SELECT invoice,kind,data,sha FROM attachments").iterate()){
    check(digest(unseal(key,f.data,f.invoice+"."+f.kind))===f.sha,"Falló la verificación de un adjunto.")
    count++
  }
  return count
}
export function snapshot(dir){
  check(existsSync(join(dir,data))&&existsSync(join(dir,secret)),"Abre el portal antes de crear una copia.")
  const key=readFileSync(join(dir,secret))
  const parent=join(dir,"copias")
  mkdirSync(parent,{recursive:true,mode:0o700})
  const name="EC-Archivo-"+new Date().toISOString().slice(0,19).replaceAll(":","-")+"-"
  const dest=mkdtempSync(join(parent,name))
  try{
    const db=new DatabaseSync(join(dir,data))
    try{
      db.exec("PRAGMA busy_timeout=6000; PRAGMA trusted_schema=OFF;")
      db.prepare("VACUUM INTO ?").run(join(dest,data))
    }finally{db.close()}
    const copy=new DatabaseSync(join(dest,data))
    let count
    try{
      copy.exec("PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; BEGIN; DELETE FROM sessions; UPDATE members SET activation=NULL,expires=NULL; COMMIT;")
      count=verify(copy,key)
    }finally{copy.close()}
    writeFileSync(join(dest,secret),key,{flag:"wx",mode:0o600})
    return {dest,count}
  }catch(e){
    rmSync(dest,{force:true,recursive:true})
    throw e
  }
}
export function restore(dir,src){
  check(![data,secret,data+"-wal",data+"-shm",data+"-journal"].some(f=>existsSync(join(dir,f))),"El destino ya tiene datos. Usa una carpeta o un volumen nuevo.")
  check([data,secret].every(f=>existsSync(join(src,f))),"La copia requiere folio.sqlite y almacen.key.")
  const key=readFileSync(join(src,secret))
  const input=new DatabaseSync(join(src,data),{readOnly:true})
  let count
  try{
    input.exec("PRAGMA trusted_schema=OFF")
    check(!input.prepare("SELECT 1 FROM sessions").get()&&!input.prepare("SELECT 1 FROM members WHERE activation IS NOT NULL").get(),"Selecciona una copia creada con el comando respaldar.")
    count=verify(input,key)
  }finally{input.close()}
  mkdirSync(dir,{recursive:true,mode:0o700})
  copyFileSync(join(src,data),join(dir,data),constants.COPYFILE_EXCL)
  writeFileSync(join(dir,secret),key,{mode:0o600,flag:"wx"})
  return count
}
