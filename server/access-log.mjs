import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, realpath, unlink } from 'node:fs/promises'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { contentPaths } from '../search.mjs'

const dayMs = 86_400_000
const dailyLimit = 16 * 1024 * 1024
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)
const knownPaths = new Set([
  ...contentPaths, '/index.html', '/stay', '/contact', '/admin',
  '/robots.txt', '/sitemap.xml', '/llms.txt', '/mark.svg',
  '/api/availability', '/api/rates', '/api/bookings', '/api/inquiries',
  '/api/lookup', '/api/cancel', '/api/admin', '/_cloudstay/ops',
])

function category(url) {
  const path = url.split('?', 1)[0]
  if (knownPaths.has(path)) return path
  if (/^\/(assets|films|images)\//.test(path)) return 'asset'
  return path.startsWith('/api/') ? 'other-api' : 'other'
}

// Keep today and the previous 29 UTC dates. Ignore symlinks and unrelated files.
async function prepare(directory, root, now) {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  if (!(await lstat(directory)).isDirectory()) throw new Error()
  const resolved = await realpath(directory)
  const webRoot = await realpath(root)
  if ((resolved + sep).startsWith(webRoot + sep)) throw new Error()
  const oldest = dayOf(now - 29 * dayMs)
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const day = /^cloudstay-access-(\d{4}-\d\d-\d\d)\.jsonl$/.exec(entry.name)?.[1]
    if (!entry.isFile() || !day || day >= oldest) continue
    const ms = Date.parse(day)
    if (Number.isFinite(ms) && dayOf(ms) === day) await unlink(join(directory, entry.name))
  }
}

// A single writer serializes the size check and append, including after restarts.
async function append(file, line) {
  const { O_WRONLY, O_APPEND, O_CREAT, O_NOFOLLOW, O_NONBLOCK } = constants
  const handle = await open(file, O_WRONLY | O_APPEND | O_CREAT | O_NOFOLLOW | O_NONBLOCK, 0o600)
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.nlink !== 1 || (info.mode & 0o077)) throw new Error()
    if (info.size + Buffer.byteLength(line) > dailyLimit) return false
    await handle.writeFile(line)
    return true
  } finally {
    await handle.close()
  }
}

export function installAccessLog(server, root, directory) {
  if (!directory) return
  const path = resolve(directory)
  if (!isAbsolute(directory) || path === sep || (path + sep).startsWith(resolve(root) + sep)) {
    console.warn('Cloudstay access log requires a private absolute directory outside the web root.')
    return
  }

  let timer
  let pending = Promise.resolve()
  let queued = 0
  let ready = false
  let fullDay
  let warnAfter = 0
  function warn() {
    if (Date.now() < warnAfter) return
    warnAfter = Date.now() + 60_000
    console.warn('Cloudstay access logging is incomplete. Check directory permissions and log limits.')
  }
  function enqueue(work) {
    queued++
    pending = pending.then(work).catch(warn).finally(() => { queued-- })
  }
  function rotate() {
    const now = Date.now()
    enqueue(async () => {
      ready = false
      await prepare(path, root, now)
      ready = true
    })
    timer = setTimeout(rotate, dayMs - now % dayMs)
    timer.unref()
  }

  rotate()
  server.once('close', () => clearTimeout(timer))
  server.prependListener('request', (req, res) => {
    const start = performance.now()
    const requestId = randomUUID()
    const route = category(req.url)
    const method = ['GET', 'HEAD', 'POST', 'OPTIONS'].includes(req.method) ? req.method : 'other'
    res.setHeader('X-Request-Id', requestId)
    // close fires once both for completed responses and disconnected clients.
    res.once('close', () => {
      const time = new Date().toISOString()
      const day = time.slice(0, 10)
      if (queued >= 512 || day === fullDay) return warn()
      const line = JSON.stringify({
        time, requestId, method, route,
        status: res.headersSent ? res.statusCode : null,
        aborted: !res.writableFinished,
        durationMs: Math.round(performance.now() - start),
      }) + '\n'
      enqueue(async () => {
        if (!ready || day === fullDay) return
        if (!await append(join(path, 'cloudstay-access-' + day + '.jsonl'), line)) {
          fullDay = day
          warn()
        }
      })
    })
  })
  return () => pending
}
