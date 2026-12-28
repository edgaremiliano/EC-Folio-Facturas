import { type Invoice, type Archive, type Kind, MAX_PDF, MAX_XML, MAX_DESC, validDate } from "../lib/folio"

export class Invalid extends Error {
  constructor(message:string,public status=400){super(message)}
}
export const stale = ()=>new Invalid("Otra sesión modificó la factura. Actualiza la lista y vuelve a intentarlo.",409)
export const isId=(s:string)=>/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s)
type Row = {id:string,issued:string,description:string,revision:number,favorite:number,deleted:number|null,kind:Kind,filename:string,bytes:number}

export async function archive(db:D1Database):Promise<Archive> {
  const query = db.prepare("SELECT i.id, i.issued, i.description, i.revision, i.favorite, i.deleted, a.kind, a.filename, a.bytes FROM invoices i JOIN attachments a ON i.id=a.invoice ORDER BY i.issued DESC, i.created DESC, a.kind")
  const list=await query.all<Row>()
  const rows = new Map<string,Invoice>()
  for (const row of list.results as Row[]){
    if (!rows.has(row.id)) rows.set(row.id,{id:row.id,description:row.description,issued:row.issued,favorite:!!row.favorite,deleted:row.deleted!=null,revision:row.revision,files:[]})
    rows.get(row.id)!.files.push({kind:row.kind,filename:row.filename,bytes:row.bytes})
  }
  return {invoices:[...rows.values()]}
}
export async function change(db:D1Database,body:Record<string,unknown>){
  if (typeof body.id!=="string"||!isId(body.id) || !Number.isInteger(body.revision)) throw new Invalid("La referencia no es válida.")
  const sql = body.action==="favorite" ? "favorite=1-favorite" : body.action==="trash" ? "deleted=?" : body.action==="restore" ? "deleted=NULL" : ""
  if(!sql) throw new Invalid("Acción no permitida.")
  const params = body.action==="trash" ? [Date.now()] : []
  const result=await db.prepare("UPDATE invoices SET "+sql+", revision=revision+1 WHERE id=? AND revision=? AND deleted IS "+(body.action==="restore"?"NOT NULL":"NULL")).bind(...params,body.id,body.revision).run()
  if(!result.meta.changes) throw stale()
}
import {validate as inspect} from "../server/validate.ts"
import {encrypt} from "./privacy.mjs"
async function validate(file:File){
  return {...await inspect(file),key:"items/"+crypto.randomUUID()}
}
export async function putInvoice(db:D1Database,bucket:R2Bucket,form:FormData,master:string) {
  const description=String(form.get("description")||"").trim().replace(/\s+/g," ")
  const issued=String(form.get("issued")||"")
  if (!validDate(issued)) throw new Invalid("Revisa la fecha de la factura.")
  if (!description || description.length>MAX_DESC || /[\x00-\x1F\x7f\u202a-\u202e\u2066-\u2069]/.test(description))throw new Invalid("Escribe una descripción de hasta 90 caracteres.")
  const edit=String(form.get("id")||"")
  const id=edit||crypto.randomUUID()
  const revision=Number(form.get("revision"))
  if (!isId(id) || (edit && !Number.isInteger(revision)))throw new Invalid("Factura no válida.")
  const parts=form.getAll("file")
  if ((!edit&&!parts.length)||parts.length>2)throw new Invalid("Agrega un PDF, un XML o los dos archivos de la misma factura.")
  const attachments:Awaited<ReturnType<typeof validate>>[]=[]
  for(const part of parts) {
    if(typeof part==="string") throw new Invalid("El archivo no es válido.")
    const item=await validate(part)
    if(attachments.some(a=>a.kind===item.kind))throw new Invalid("Solo puedes agregar un archivo de cada formato.")
    const found=await db.prepare("SELECT i.deleted FROM attachments a JOIN invoices i ON i.id=a.invoice WHERE a.digest=?").bind(item.digest).first<{deleted:number|null}>()
    if(found)throw new Invalid(found.deleted?"Esta factura está en la papelera. Puedes restaurarla.":"Este archivo ya está en tu archivo de facturas.",409)
    attachments.push(item)
  }
  const writes:D1PreparedStatement[]=[]
  if(edit) {
    const exists=await db.prepare("SELECT revision FROM invoices WHERE id=? AND deleted IS NULL").bind(id).first<{revision:number}>()
    if(!exists||exists.revision!==revision)throw stale()
    writes.push(db.prepare("UPDATE invoices SET issued=?, description=?,revision=revision+1 WHERE id=? AND revision=? AND deleted IS NULL").bind(issued,description,id,revision))
  } else {
    writes.push(db.prepare("INSERT INTO invoices (id,issued,description,created) VALUES (?,?,?,?)").bind(id,issued,description,Date.now()))
  }
  const staged:string[]=[]
  try{
    for(const a of attachments) {
      await bucket.put(a.key,await encrypt(master,a.key,a.bytes),{httpMetadata:{contentType:"application/octet-stream"}})
      staged.push(a.key)
      // changes() is evaluated in this transaction, so a stale edit never attaches a file.
      writes.push(db.prepare("INSERT INTO attachments (object_key,invoice,kind,filename,bytes,digest) SELECT ?,?,?,?,?,?"+(edit?" WHERE changes()=1":"")).bind(a.key,id,a.kind,a.filename,a.bytes.byteLength,a.digest))
    }
    const results=await db.batch(writes)
    if(results.some(result=>!result.meta.changes)) throw stale()
  }catch(e) {
    // Only discard unreferenced objects, including after an uncertain transaction outcome.
    for (const key of staged) {
      try{
        if(!await db.prepare("SELECT 1 FROM attachments WHERE object_key=?").bind(key).first())await bucket.delete(key)
      }catch{/* Leave the object intact if storage is unreachable. */}
    }
    if(e instanceof Error && /unique constraint/i.test(e.message))throw new Invalid("Ya existe ese archivo o formato en el registro. Actualiza la lista.",409)
    throw e
  }
  return id
}
