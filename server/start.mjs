import { discoverable, guestPathFor, localized, publicOrigin } from '../search.mjs'
import { createServer } from 'node:http'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sharePage } from './social.mjs'
import { discoveryFiles } from './discovery.mjs'
import { api } from './api.mjs'
import { installAccessLog } from './access-log.mjs'
import { createOpsHealth } from './ops-health.mjs'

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

export function accessLogDirectory(config) {
  // systemd supplies STATE_DIRECTORY to the Cloudstay unit. Explicit '' opts out.
  if (config.CLOUDSTAY_ACCESS_LOG_DIR !== undefined) return config.CLOUDSTAY_ACCESS_LOG_DIR
  if (config.STATE_DIRECTORY === '/var/lib/cloudstay') return '/var/lib/cloudstay/access-logs'
}

export function createApp(root, handleApi = api, config = process.env) {
  const file = resolve(root, '.prerender.json')
  const rendered = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  const origin = publicOrigin(config.PUBLIC_ORIGIN)
  const mode = rendered?.views['/experiences'] && rendered.views['/experiences?lang=zh']
    ? config.CLOUDSTAY_SEARCH : 'preview'
  const files = discoveryFiles(origin, mode)
  const opsHealth = createOpsHealth(config.CLOUDSTAY_OPS_FILE)
  const server = createServer(async (req, res) => {
    const delimiter = req.url.indexOf('?')
    const path = delimiter < 0 ? req.url : req.url.slice(0, delimiter)
    const query = delimiter < 0 ? '' : req.url.slice(delimiter + 1)
    res.setHeader('X-Robots-Tag', 'noindex')
    if (path === '/api' || path.startsWith('/api/')) return handleApi(req, res)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    }
    try {
      if (opsHealth && path === '/_cloudstay/ops') return await opsHealth(req, res)
      if (files.has(path)) {
        const body = files.get(path)
        return res.writeHead(200, {
          'Content-Type': (path.endsWith('.xml') ? 'application/xml' : 'text/plain') + '; charset=utf-8',
          'Content-Length': Buffer.byteLength(body),
          'Cache-Control': 'public, max-age=300',
        }).end(body)
      }
      if (path === '/sitemap.xml' || path === '/llms.txt') return res.writeHead(404).end()
      const relative = decodeURIComponent(path).slice(1)
      if (relative.split('/').some((segment) => segment.startsWith('.'))) {
        return res.writeHead(404).end()
      }
      const normalized = path === '/index.html' ? '/' : path.replace(/\/$/, '') || '/'
      if (normalized !== path && path !== '/' && guestPathFor(normalized) !== '/404') {
        const lang = new URLSearchParams(query).get('lang')
        return res.writeHead(308, { Location: localized(normalized, lang) }).end()
      }
      const missing = !extname(relative) && guestPathFor(path) === '/404'
      const file = await realpath(resolve(root, extname(relative) ? relative : 'index.html'))
      if (!file.startsWith(root + sep)) return res.writeHead(404).end()
      const headers = {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        'Cache-Control': file.endsWith('.html') ? 'no-cache'
          : relative.startsWith('assets/') ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
      }
      if (file.endsWith('.mp4')) return await serveFilm(file, req, res, headers)
      let body = await readFile(file)
      if (file === resolve(root, 'index.html') && body.includes('</head>')) {
        const route = missing ? '/404' : path
        headers['Content-Language'] = route === '/admin' || new URLSearchParams(query).get('lang') === 'zh'
          ? 'zh-CN' : 'en-NZ'
        if (discoverable(route, origin, mode)) res.removeHeader('X-Robots-Tag')
        body = Buffer.from(sharePage(body.toString(), route, query, origin, mode, rendered))
      } else if (relative.startsWith('assets/')) {
        res.removeHeader('X-Robots-Tag')
      }
      res.writeHead(missing ? 404 : 200, { ...headers, 'Content-Length': body.length })
      res.end(body)
    } catch {
      if (res.headersSent) return res.destroy()
      res.writeHead(404).end()
    }
  })
  installAccessLog(server, root, accessLogDirectory(config))
  return server
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3000)
  const host = process.env.CLOUDSTAY_HOST || '0.0.0.0'
  const root = fileURLToPath(new URL('../dist', import.meta.url))
  await realpath(resolve(root, 'index.html'))
  await realpath(resolve(root, '.prerender.json'))
  createApp(root).listen(port, host, () => console.log(`Cloudstay listening on port ${port}`))
}
