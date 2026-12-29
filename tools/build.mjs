import {build as web} from 'vite'
import {build as server} from 'esbuild'
import {resolve} from 'node:path'
import {copyFileSync,renameSync} from 'node:fs'
copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs','public/lector-pdf.mjs')
await web({configFile:false,resolve:{alias:{'@':resolve('.')}},build:{rolldownOptions:{input:resolve('portal.html')},outDir:"web",sourcemap:false,emptyOutDir:true}})
renameSync('web/portal.html','web/index.html')
await server({entryPoints:['server/server.mjs'],outfile:'folio.cjs',platform:'node',target:'node24.12',format:'cjs',bundle:true,legalComments:'eof'})
