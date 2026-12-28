import {randomUUID} from 'node:crypto'
import {validate} from "./validate.ts"
import {validDate,MAX_DESC} from '../lib/folio.ts'
import {check,seal,unseal,digest,atomic} from './security.mjs'

const stale="Se modificó la factura en otra sesión. Actualiza la página."
export function vault(db,key){
  db.exec("CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY,description TEXT NOT NULL,issued TEXT NOT NULL,created INTEGER NOT NULL,favorite INTEGER DEFAULT 0 NOT NULL,deleted INTEGER DEFAULT 0 NOT NULL,revision INTEGER DEFAULT 1 NOT NULL); CREATE TABLE IF NOT EXISTS attachments(invoice TEXT NOT NULL REFERENCES invoices(id),kind TEXT NOT NULL,filename TEXT NOT NULL,bytes INTEGER NOT NULL,sha TEXT NOT NULL UNIQUE,data BLOB NOT NULL,PRIMARY KEY(invoice,kind)); CREATE TABLE IF NOT EXISTS control(name TEXT PRIMARY KEY,value TEXT NOT NULL);")
  const keyId=digest(key)
  db.prepare("INSERT OR IGNORE INTO control VALUES ('storage',?)").run(keyId)
  check(db.prepare("SELECT value FROM control WHERE name='storage'").get().value===keyId,"La llave de almacenamiento no corresponde a la base de datos.")
  const imported=()=>!!db.prepare("SELECT 1 FROM control WHERE name='imported'").get()
  function store(info,inputs){
    const {issued,id,revision}=info
    const description=String(info.description||"").trim().replace(/\s+/g," ")
    check(validDate(issued)&&description&&description.length<=MAX_DESC&&!/[\x00-\x1F\x7f\u202a-\u202e\u2066-\u2069]/.test(description),"Revisa la fecha y la descripción.")
    check((id||inputs.length)&&inputs.length<=2,"Adjunta un PDF, un XML o ambos.")
    const invoice=id||randomUUID()
    if(id){
      const out=db.prepare("UPDATE invoices SET description=?, issued=?, revision=revision+1 WHERE id=? AND revision=? AND deleted=0").run(description,issued,id,Number(revision))
      check(out.changes,stale,409)
    }else db.prepare("INSERT INTO invoices(id,description,issued,created)VALUES(?,?,?,?)").run(invoice,description,issued,Date.now())
    for(const {kind,filename,digest:sha,bytes} of inputs){
      const dup=db.prepare("SELECT i.deleted FROM attachments a JOIN invoices i ON a.invoice=i.id WHERE a.sha=?").get(sha)
      check(!dup,dup?.deleted?"El archivo está en la papelera. Puedes restaurarlo.":"El archivo ya está guardado.",409)
      check(!db.prepare("SELECT 1 FROM attachments WHERE invoice=? AND kind=?").get(invoice,kind),"Ya existe ese formato en la factura.",409)
      db.prepare("INSERT INTO attachments VALUES(?,?,?,?,?,?)").run(invoice,kind,filename,bytes.byteLength,sha,seal(key,Buffer.from(bytes),invoice+"."+kind))
    }
    return invoice
  }
  function getFile(id,kind){
    const a=db.prepare("SELECT * FROM attachments WHERE invoice=? AND kind=?").get(id,kind)
    check(a,"No se encontró el archivo.",404)
    const data=unseal(key,a.data,id+"."+kind)
    check(digest(data)===a.sha,"No se pudo recuperar el documento.",500)
    return {filename:a.filename,data}
  }
  return {
    available:()=>!imported(),
    async importBackup(payload){
      check(!imported(),"Ya se importaron los documentos.",409)
      check(Array.isArray(payload)&&payload.length===3,"El paquete está incompleto.")
      const rows=[]
      for(const item of payload){
        check(item&&typeof item.issued==="string"&&typeof item.description==="string"&&Array.isArray(item.files)&&item.files.length>0&&item.files.length<=2,"Revisa los datos del paquete.")
        const inputs=[]
        for(const f of item.files){
          check(f&&typeof f.name==="string"&&typeof f.data==="string"&&f.name.length<256,"Adjunto no válido.")
          inputs.push(await validate(new File([Buffer.from(f.data,"base64")],f.name)))
        }
        rows.push([{issued:item.issued,description:item.description},inputs])
      }
      check(rows.flatMap(r=>r[1]).filter(f=>f.kind==="pdf").length===3,"El paquete no incluye los tres PDF.")
      return atomic(db,()=>{
        check(!imported(),"Ya se importaron los documentos.",409)
        let count=0
        for(const [item,inputs] of rows){
          const id=store(item,inputs)
          for(const f of inputs){
            check(getFile(id,f.kind).data.equals(Buffer.from(f.bytes)),"No se pudo verificar la importación.",500)
            count++
          }
        }
        check(count===4,"El respaldo está incompleto.")
        db.prepare("INSERT INTO control VALUES('imported',?)").run(new Date().toISOString())
        return {count:rows.length}
      })
    },
    list(){
      const records=db.prepare("SELECT id,description,issued,revision,favorite,deleted FROM invoices ORDER BY issued DESC,created DESC,rowid DESC").all()
      const groups=new Map(records.map(i=>[i.id,{...i,favorite:!!i.favorite,deleted:!!i.deleted,files:[]}]))
      for(const {invoice,...file} of db.prepare("SELECT invoice,kind,filename,bytes FROM attachments ORDER BY kind").all())groups.get(invoice).files.push(file)
      return {invoices:[...groups.values()]}
    },
    file:getFile,
    async save(form){
      const fields={}
      for(const field of ["issued","description","id","revision"])fields[field]=String(form.get(field)||"")
      const inputs=[]
      for(const f of form.getAll("file")){
        check(typeof f!=="string","Archivo inválido.")
        inputs.push(await validate(f))
      }
      return {id:atomic(db,()=>store(fields,inputs))}
    },
    patch({id,revision,action}){
      check(typeof id==="string"&&Number.isInteger(revision)&&["favorite","trash","restore"].includes(action),"Acción no válida.")
      const clause=action==="favorite"?"favorite=1-favorite":action==="trash"?"deleted=1":"deleted=0"
      const result=db.prepare("UPDATE invoices SET "+clause+",revision=revision+1 WHERE id=? AND revision=? AND deleted=?").run(id,revision,action==="restore"?1:0)
      check(result.changes,stale,409)
      return {ok:true}
    }
  }
}
