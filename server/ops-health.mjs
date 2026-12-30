import { constants } from 'node:fs'
import { open } from 'node:fs/promises'

const states = new Set(['ok', 'warning', 'critical', 'unknown'])
const state = (value) => states.has(value) ? value : 'unknown'
const unknown = { ok: false, backup: 'unknown', traffic: 'unknown', service: 'unknown' }

async function readSnapshot(file) {
  const { O_RDONLY, O_NONBLOCK, O_NOFOLLOW } = constants
  const handle = await open(file, O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
  try {
    const info = await handle.stat()
    if (!info.isFile() || !info.size || info.size > 4096) return unknown
    const buffer = Buffer.alloc(info.size)
    const { bytesRead } = await handle.read(buffer)
    if (bytesRead !== info.size) return unknown
    const data = JSON.parse(buffer.toString('utf8'))
    if (!Number.isSafeInteger(data?.at)) return unknown
    const age = Math.floor(Date.now() / 1000) - data.at
    if (age < 0 || age > 300) return unknown

    // Only these enum values are public. Never echo file contents or errors.
    const backup = state(data.backup)
    const traffic = state(data.traffic)
    const service = state(data.service)
    const ok = backup === 'ok' && traffic === 'ok' && service === 'ok'
    return { ok, backup, traffic, service }
  } finally {
    await handle.close()
  }
}

export function createOpsHealth(file) {
  if (!file) return
  let pending
  return async (req, res) => {
    // Concurrent probes share one open descriptor, never a cached result.
    pending ??= readSnapshot(file).catch(() => unknown).finally(() => { pending = undefined })
    const report = await pending
    const body = JSON.stringify(report)
    res.writeHead(report.ok ? 200 : 503, {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'X-Content-Type-Options': 'nosniff',
    }).end(req.method === 'HEAD' ? undefined : body)
  }
}
