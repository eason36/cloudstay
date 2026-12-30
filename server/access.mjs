import { createHash, timingSafeEqual } from 'node:crypto'
import { isIP, SocketAddress } from 'node:net'

const localPeers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const clientHeader = 'x-cloudstay-client-ip'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function digest(value) {
  return createHash('sha256').update(value).digest()
}

function clientAddress(req, trustProxy) {
  const peer = req.socket.remoteAddress
  if (!trustProxy || !localPeers.has(peer)) return peer

  // Local Caddy must overwrite this header. Fall back to the peer on ambiguity.
  const values = req.headersDistinct?.[clientHeader] ?? [req.headers[clientHeader]]
  const ip = values[0]
  if (values.length !== 1 || typeof ip !== 'string' || ip.length > 45 || ip.includes('%')) return peer
  const family = isIP(ip)
  if (family === 4) return ip
  if (family !== 6) return peer
  const canonical = SocketAddress.parse('[' + ip + ']')?.address
  return canonical?.replace(/^::ffff:(?=\d+\.)/, '') ?? peer
}

export function createAccess(adminToken, env = process.env) {
  const trustProxy = env.CLOUDSTAY_TRUST_PROXY === '1'
  const expected = adminToken?.trim().length >= 32 ? digest('Bearer ' + adminToken) : null
  const limits = new Map()
  const windowMs = 60_000
  let nextSweep = Date.now() + windowMs

  // Limit memory and keep bad credentials separate from authenticated traffic.
  function limit(req, category, max) {
    const now = Date.now()
    if (now >= nextSweep) {
      for (const [key, entry] of limits) {
        if (entry.until <= now) limits.delete(key)
      }
      nextSweep = now + windowMs
    }
    const key = category + ':' + clientAddress(req, trustProxy)
    let entry = limits.get(key)
    if (!entry || entry.until <= now) {
      if (!entry && limits.size >= 10000) throw new RequestError(429, 'Please retry shortly.')
      entry = { count: 0, until: now + windowMs }
      limits.set(key, entry)
    }
    if (++entry.count > max) throw new RequestError(429, 'Please retry shortly.')
  }

  return function authorize(req, path) {
    if (
      req.headers['sec-fetch-site'] === 'cross-site' &&
      (req.method === 'POST' || path === '/api/admin')
    ) {
      throw new RequestError(403, 'Cross-site request denied.')
    }
    switch (path) {
      case '/api/admin':
        if (!expected) throw new RequestError(503, 'Administration is disabled.')
        if (!timingSafeEqual(expected, digest(req.headers.authorization ?? ''))) {
          limit(req, 'admin-failed', 12)
          throw new RequestError(401, 'Authorization required.')
        }
        return limit(req, 'admin', 240)
      case '/api/lookup':
      case '/api/cancel':
        return limit(req, 'guest', 30)
      case '/api/inquiries':
        return limit(req, 'inquiries', 10)
      case '/api/bookings':
        return limit(req, 'bookings', 60)
    }
  }
}
