import { pages } from '../pages.mjs'
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sharePage } from './social.mjs'
import { residenceAt } from '../houses.mjs'
import { api } from './api.mjs'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
}

// Media clients (including mobile Safari) can start with a two-byte range probe.
async function serveFilm(file, req, res, headers) {
  const { size } = await stat(file)
  headers['Accept-Ranges'] = 'bytes'
  const range = req.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
  let start = 0
  let end = size - 1
  let status = 200
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
    if (start > end) {
      return res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + size }).end()
    }
    status = 206
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  }
  res.writeHead(status, { ...headers, 'Content-Length': end - start + 1 })
  if (req.method === 'HEAD' || !size) return res.end()
  await pipeline(createReadStream(file, { start, end }), res)
}

export function createApp(root, handleApi = api) {
  return createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    if (path === '/api' || path.startsWith('/api/')) return handleApi(req, res)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    }
    try {
      const relative = decodeURIComponent(path).slice(1)
      if (relative.split('/').some((segment) => segment.startsWith('.'))) {
        return res.writeHead(404).end()
      }
      const missing =
        path === '/404' ||
        (relative && !extname(relative) && !residenceAt(path) && !Object.hasOwn(pages, path))
      const file = await realpath(resolve(root, extname(relative) ? relative : 'index.html'))
      if (!file.startsWith(root + sep)) return res.writeHead(404).end()
      const headers = {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        'Cache-Control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
      }
      if (file.endsWith('.mp4')) return await serveFilm(file, req, res, headers)
      let body = await readFile(file)
      if (file === resolve(root, 'index.html') && body.includes('</head>')) {
        body = Buffer.from(sharePage(body.toString(), missing ? '/404' : path, req.url.split('?')[1]))
      }
      res.writeHead(missing ? 404 : 200, { ...headers, 'Content-Length': body.length })
      res.end(body)
    } catch {
      if (res.headersSent) return res.destroy()
      res.writeHead(404).end()
    }
  })
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3000)
  const root = fileURLToPath(new URL('../dist', import.meta.url))
  await realpath(resolve(root, 'index.html'))
  createApp(root).listen(port, '0.0.0.0', () => console.log(`Cloudstay listening on port ${port}`))
}
