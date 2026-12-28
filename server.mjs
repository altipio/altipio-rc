import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
const folder = resolve(import.meta.dirname, process.env.BUILD_DIR || 'dist')
export function serve(port = Number(process.env.PORT || 4173), prefix = '/') {
  const server = createServer(async (req, res) => {
    if (!req.url.startsWith(prefix)) return res.writeHead(404).end()
    const file = req.url.split('?')[0].slice(prefix.length) || 'index.html'
    const mime = ['LICENSE', 'NOTICE'].includes(file) ? 'text/plain' : {
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'text/javascript',
      '.txt': 'text/plain',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.webp': 'image/webp',
      '.webmanifest': 'application/manifest+json',
    }[extname(file)]
    try {
      if (!mime || !/^[a-zA-Z0-9._-]+$/.test(file)) throw Error()
      const data = await readFile(join(folder, file))
      res.writeHead(200, { 'Content-Type': mime + (mime.startsWith('image/') ? '' : '; charset=utf-8') })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  return server.listen(port, 'localhost', () => console.log('http://localhost:' + server.address().port))
}
if (process.argv[1] === new URL(import.meta.url).pathname) serve()
