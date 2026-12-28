import type {PDFDocumentLoadingTask} from "pdfjs-dist"
export async function startPdf(data:Uint8Array<ArrayBuffer>):Promise<PDFDocumentLoadingTask>{
  const lib=await import("pdfjs-dist")
  lib.GlobalWorkerOptions.workerSrc="/lector-pdf.mjs"
  const task=lib.getDocument({data,isEvalSupported:false,useWasm:false,useSystemFonts:true,enableXfa:false,disableStream:true,maxImageSize:16000000,stopAtErrors:false})
  task.onPassword=()=>{void task.destroy()}
  return task
}
export async function pdfText(data:Uint8Array<ArrayBuffer>){
  const task=await startPdf(data)
  try {
    const doc=await task.promise
    const page=await doc.getPage(1)
    const content=await page.getTextContent()
    return content.items.map(i=>("str" in i)?i.str:"").join(" ").toUpperCase()
  }finally{await task.destroy()}
}
