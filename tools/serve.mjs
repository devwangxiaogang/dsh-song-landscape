/**
 * Static preview & dev HTTP server for dsh-song-landscape.
 *
 * Reproduces the real DSH plugin asset/client routes locally:
 *   /plugins/dsh-song-landscape/assets/<file>  →  lib/assets/<file>
 *   /plugins/dsh-song-landscape/client(.js)    →  lib/client.js
 *   everything else                            →  package root (preview/, art/, refs/, …)
 *
 * Exports `createHandler(rootDir)` and `startServer(opts)` so bake/QA scripts
 * can mount an ephemeral in-process HTTP server on 127.0.0.1:0 alongside CDP
 * (required on Windows where separate sandboxed commands cannot share localhost).
 *
 * CLI usage:
 *   node tools/serve.mjs [port]
 */
import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

const ASSET_ROUTE = /^\/plugins\/(?:@[^/]+\/[^/]+|[^@/][^/]*)\/assets\/(.+)$/
const CLIENT_ROUTE = /^\/plugins\/(?:@[^/]+\/[^/]+|[^@/][^/]*)\/client(?:\.js)?$/

/**
 * Create a Node HTTP request handler serving `rootDir` with DSH plugin routes.
 * @param {string} [rootDir]
 */
export function createHandler(rootDir = DEFAULT_ROOT) {
  const root = resolve(rootDir)
  const rootPrefix = root.endsWith('\\') || root.endsWith('/') ? root : `${root}${process.platform === 'win32' ? '\\' : '/'}`

  return (req, res) => {
    let urlPath = '/'
    try {
      urlPath = decodeURIComponent((req.url ?? '/').split('?')[0])
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('bad request')
      return
    }

    if (urlPath === '/favicon.ico') {
      res.writeHead(204, { 'cache-control': 'no-store' }).end()
      return
    }

    let rel
    const assetMatch = ASSET_ROUTE.exec(urlPath)
    if (assetMatch) {
      rel = join('lib/assets', normalize(assetMatch[1]))
    } else if (CLIENT_ROUTE.test(urlPath)) {
      rel = join('lib', 'client.js')
    } else {
      const cleaned = normalize(urlPath).replace(/^([/\\])+/, '')
      rel = cleaned || join('preview', 'index.html')
    }

    const file = resolve(root, rel)
    if (file !== root && !file.startsWith(rootPrefix)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('forbidden')
      return
    }

    let info
    try {
      info = statSync(file)
      if (info.isDirectory()) {
        const idx = join(file, 'index.html')
        info = statSync(idx)
        res.writeHead(200, {
          'content-type': MIME_TYPES['.html'],
          'content-length': info.size,
          'cache-control': 'no-store',
        })
        createReadStream(idx).pipe(res)
        return
      }
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end(`not found: ${urlPath}`)
      return
    }

    const ext = extname(file).toLowerCase()
    res.writeHead(200, {
      'content-type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'content-length': info.size,
      'cache-control': 'no-store',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(file).pipe(res)
  }
}

/**
 * Start an HTTP server bound to `host:port` (port 0 picks an ephemeral port).
 * @param {{ rootDir?: string, port?: number, host?: string }} [opts]
 */
export function startServer(opts = {}) {
  const { rootDir = DEFAULT_ROOT, port = 0, host = '127.0.0.1' } = opts
  const server = createServer(createHandler(rootDir))
  return new Promise((ok, fail) => {
    server.once('error', fail)
    server.listen(port, host, () => {
      server.off('error', fail)
      const addr = server.address()
      const boundPort = typeof addr === 'object' && addr ? addr.port : port
      const url = `http://${host}:${boundPort}`
      const close = () =>
        new Promise((done) => {
          server.close(() => done())
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
        })
      ok({ server, port: boundPort, url, close })
    })
  })
}

const isMain = resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1] || '')
if (isMain) {
  const port = Number(process.argv[2] ?? 54788)
  const srv = await startServer({ port })
  console.log(`dsh-song-landscape preview server:`)
  console.log(`  shell    : ${srv.url}/preview/index.html?mode=song&school=qinglv&tone=light`)
  console.log(`  settings : ${srv.url}/preview/settings.html?mode=song&tone=light`)
  console.log(`  platelab : ${srv.url}/preview/plate-lab.html?school=qinglv&tone=light&mood=clear`)
}
