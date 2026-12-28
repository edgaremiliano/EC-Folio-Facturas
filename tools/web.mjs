import {readFileSync,readdirSync} from "node:fs"
import {build} from "esbuild"

const media={js:"text/javascript",mjs:"text/javascript",css:"text/css",html:"text/html; charset=utf-8",woff2:"font/woff2",svg:"image/svg+xml",webp:"image/webp",txt:"text/plain; charset=utf-8"}
const assets={}
for(const file of readdirSync("web",{recursive:true})){
  const path=file.replaceAll("\\","/")
  if(!/^(assets\/)?[\w-]+\.(m?js|woff2|css|txt|html|webp|svg)$/.test(path))continue
  assets["/"+path]=[media[path.split(".").pop()],readFileSync("web/"+path).toString("base64")]
}
if(!assets["/index.html"]||!assets["/archivo.webp"]||!assets["/lector-pdf.mjs"])throw Error("Primero ejecuta npm run build.")
await build({
  entryPoints:["cloud/worker.mjs"],format:"esm",platform:"browser",target:"es2022",bundle:true,minify:true,
  outfile:"dist/server/index.js",legalComments:"eof",
  plugins:[{name:"assets",setup(build){
    build.onResolve({filter:/^folio:assets$/},()=>({path:"folio:assets",namespace:"assets"}))
    build.onLoad({filter:/.*/,namespace:"assets"},()=>({contents:"export const assets="+JSON.stringify(assets)}))
  }}]
})
