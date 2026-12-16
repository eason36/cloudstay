import { createHash, timingSafeEqual } from 'node:crypto'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function digest(value) {
  return createHash('sha256').update(value).digest()
}

export function createAccess(adminToken) {
  const expected = adminToken?.trim().length >= 32 ? digest('Bearer ' + adminToken) : null
  const limits = new Map()
  const windowMs = 60_000
  let nextSweep = Date.now() + windowMs

  // Use the actual peer, never an arbitrary client-supplied forwarded address.
  // Limit memory and keep bad credentials separate from authenticated traffic.
  function limit(req, category, max) {
    const now = Date.now()
    if (now >= nextSweep) {
      for (const [key, entry] of limits) {
        if (entry.until <= now) limits.delete(key)
      }
      nextSweep = now + windowMs
    }
    const key = category + ':' + req.socket.remoteAddress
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
