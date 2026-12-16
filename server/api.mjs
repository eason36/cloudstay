import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { houses } from '../houses.mjs'
import { createAccess, RequestError } from './access.mjs'
import {
  operations,
  setupOperations,
  transact,
  validateContact,
  validateStay,
} from './operations.mjs'

const nzDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' })

const routes = new Map([
  ['/api/availability', ['GET']],
  ['/api/rates', ['GET']],
  ['/api/bookings', ['POST']],
  ['/api/inquiries', ['POST']],
  ['/api/lookup', ['POST']],
  ['/api/cancel', ['POST']],
  ['/api/admin', ['GET', 'POST']],
])

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Use application/json.')
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 16384) throw new RequestError(413, 'Request too large.')
    chunks.push(chunk)
  }
  let input
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'Invalid JSON.')
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new RequestError(400, 'Expected a JSON object.')
  }
  return input
}

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(data))
}

export function openBookings(
  file = process.env.CLOUDSTAY_DB ||
    fileURLToPath(new URL('../data/bookings.sqlite', import.meta.url)),
) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS bookings (
      reference TEXT PRIMARY KEY NOT NULL,
      house_id TEXT NOT NULL,
      check_in TEXT NOT NULL,
      check_out TEXT NOT NULL,
      guests INTEGER NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      note TEXT NOT NULL,
      total_nzd INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS booking_dates ON bookings (house_id, check_in, check_out);
    CREATE TABLE IF NOT EXISTS booking_requests (
      key_hash TEXT PRIMARY KEY NOT NULL,
      request_hash TEXT NOT NULL,
      reference TEXT NOT NULL UNIQUE REFERENCES bookings(reference)
    );
  `)
  setupOperations(db)
  return db
}

export function createApi(
  db,
  now = () => new Date(),
  adminToken = process.env.CLOUDSTAY_ADMIN_TOKEN,
) {
  const authorize = createAccess(adminToken)
  const today = () => nzDate.format(now())
  const { busy, rates, inquiry, guest, dashboard, manage } = operations(db, today)
  const reserve = db.prepare(`
    INSERT INTO bookings
      (reference, house_id, check_in, check_out, guests, name, email, note, total_nzd)
    VALUES ($reference, $house, $arrival, $departure, $guests, $name, $email, $note, $total)
  `)

  function book(input) {
    const { houseId, checkIn, checkOut, guests, name, email, note = '' } = input
    validateStay(input, today())
    const house = houses.find((h) => h.id === houseId)
    if (!house || guests > house.capacity) throw new RequestError(400, 'Choose a suitable house.')
    validateContact(input)
    const nightly = rates()[houseId]
    if (input.expectedRate !== undefined && nightly !== input.expectedRate) {
      throw new RequestError(412, 'Nightly rate changed. Review the current price before booking.')
    }
    if (busy(houseId, checkIn, checkOut)) {
      throw new RequestError(409, 'This house is no longer available for those dates.')
    }

    // ISO date-only strings parse at UTC midnight, independent of DST.
    const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000
    const total = nights * nightly
    const reference = 'CS-' + randomBytes(6).toString('hex').toUpperCase()
    reserve.run({
      reference,
      house: houseId,
      arrival: checkIn,
      departure: checkOut,
      guests,
      name: name.trim(),
      email: email.trim(),
      note: note.trim(),
      total,
    })
    return { reference, total, status: 'pending' }
  }

  const lookup = db.prepare(`
    SELECT request_hash, reference, total_nzd AS total, status
    FROM booking_requests JOIN bookings USING (reference) WHERE key_hash = ?
  `)
  const remember = db.prepare(`
    INSERT INTO booking_requests (key_hash, request_hash, reference) VALUES (?, ?, ?)
  `)
  const hash = (value) => createHash('sha256').update(value).digest('hex')
  function bookOnce(key, input) {
    const { houseId, checkIn, checkOut, guests, name, email, note = '' } = input
    const keyHash = hash(key)
    // Preserve the exact digest format used before expectedRate was introduced.
    const fields = [houseId, checkIn, checkOut, guests, name, email, note]
    if (input.expectedRate !== undefined) fields.push(input.expectedRate)
    const requestHash = hash(JSON.stringify(fields))

    return transact(db, () => {
      const previous = lookup.get(keyHash)
      if (previous && previous.request_hash !== requestHash) {
        throw new RequestError(422, 'Idempotency key already used for a different request.')
      }
      const receipt = previous
        ? { reference: previous.reference, total: previous.total, status: previous.status }
        : book(input)
      if (!previous) remember.run(keyHash, requestHash, receipt.reference)
      return { code: previous ? 200 : 201, receipt }
    })
  }

  return async function handle(req, res) {
    try {
      const [path, query] = req.url.split('?')
      const methods = routes.get(path)
      if (!methods) return json(res, 404, { error: 'Unknown endpoint.' })
      if (!methods.includes(req.method)) {
        res.setHeader('Allow', methods.join(', '))
        return json(res, 405, { error: 'Method not allowed.' })
      }
      authorize(req, path)
      if (req.method === 'GET') {
        if (path === '/api/admin') return json(res, 200, dashboard())
        if (path === '/api/rates') return json(res, 200, { rates: rates() })
        const params = new URLSearchParams(query)
        const checkIn = params.get('checkIn')
        const checkOut = params.get('checkOut')
        const guests = Number(params.get('guests'))
        validateStay({ checkIn, checkOut, guests }, today())
        const result = transact(
          db,
          () => ({
            available: houses
              .filter((h) => h.capacity >= guests && !busy(h.id, checkIn, checkOut))
              .map((h) => h.id),
            rates: rates(),
          }),
          false,
        )
        return json(res, 200, result)
      }

      const input = await readJson(req)
      if (path === '/api/admin') {
        manage(input)
        return json(res, 200, { ok: true })
      }
      if (path === '/api/inquiries') {
        inquiry(input)
        return json(res, 201, { ok: true })
      }
      if (path === '/api/lookup' || path === '/api/cancel') {
        return json(res, 200, guest(input, path === '/api/cancel'))
      }
      const key = req.headers['idempotency-key']
      if (key === undefined)
        return json(
          res,
          201,
          transact(db, () => book(input)),
        )
      if (!/^[a-zA-Z0-9_-]{32,128}$/.test(key))
        throw new RequestError(400, 'Invalid idempotency key.')
      const { code, receipt } = bookOnce(key, input)
      return json(res, code, receipt)
    } catch (error) {
      if (error.status === 429) res.setHeader('Retry-After', '60')
      if (error.status === 401) res.setHeader('WWW-Authenticate', 'Bearer')
      if (error instanceof RequestError) return json(res, error.status, { error: error.message })
      console.error('Booking service error:', error.code)
      json(res, 500, { error: 'Booking service unavailable.' })
    }
  }
}

let handler
export async function api(req, res) {
  if (!handler) {
    try {
      handler = createApi(openBookings())
    } catch (error) {
      console.error('Could not open booking database:', error.code)
      return json(res, 503, { error: 'Booking service unavailable.' })
    }
  }
  return handler(req, res)
}
