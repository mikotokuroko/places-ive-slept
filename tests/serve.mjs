import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, extname, sep } from 'node:path'

const base = '/places-ive-slept/'
const root = fileURLToPath(new URL('../docs/',import.meta.url))
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2',
  '.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png','.txt':'text/plain'}

export async function serve(port=0) {
  const server = createServer(async (req,res) => {
    try {
      const path = new URL(req.url,'http://localhost').pathname
      if (!path.startsWith(base)) throw new Error()
      const filename = resolve(root,decodeURIComponent(path.slice(base.length)) || 'index.html')
      if (!filename.startsWith(resolve(root)+sep)) throw new Error()
      const file = await readFile(filename)
      res.setHeader('Content-Type',types[extname(filename)] || 'application/octet-stream')
      res.end(file)
    } catch { res.writeHead(404).end() }
  })
  await new Promise((ok,fail)=>server.listen(port,'127.0.0.1',ok).once('error',fail))
  return { url:'http://127.0.0.1:'+server.address().port+base, close:()=>server.close() }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = await serve(43177)
  console.log(site.url)
}
