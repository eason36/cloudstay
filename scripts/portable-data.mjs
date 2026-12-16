// An in-memory simulation, isolated from the real Node/SQLite API.
import { houses } from '../houses.mjs'
const rates = Object.fromEntries(houses.map((h) => [h.id, h.nightlyNZD]))
const data = { rates, bookings: [], blocks: [], inquiries: [] }
let serial = 0
const retries = new Map()
const reply = (content, status = 200) =>
  new Response(JSON.stringify(content), { status, headers: { 'Content-Type': 'application/json' } })
const fail = (status) => reply({ error: 'Demo request failed.' }, status)
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date())
const validDates = ({ checkIn, checkOut }) =>
  checkIn >= today() && checkOut > checkIn && Number.isFinite(Date.parse(checkOut) - Date.parse(checkIn))
const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const available = (id, stay) =>
  ![...data.bookings, ...data.blocks].some(
    (row) =>
      row.houseId === id &&
      row.status !== 'cancelled' &&
      row.checkIn < stay.checkOut &&
      stay.checkIn < row.checkOut,
  )
const validHouse = (id) => houses.some((h) => h.id === id)
const receipt = ({ reference, total, status }) => ({ reference, total, status })

function booking(input, key) {
  const { houseId, checkIn, checkOut, guests, name, email, note = '', expectedRate } = input
  const previous = retries.get(key)
  if (previous) return previous.body === JSON.stringify(input) ? reply(receipt(previous.row)) : fail(422)
  const house = houses.find((h) => h.id === houseId)
  if (
    !house ||
    guests < 1 ||
    guests > house.capacity ||
    !validDates(input) ||
    !name.trim() ||
    !validEmail(email)
  )
    return fail(400)
  if (!available(houseId, input)) return fail(409)
  if (expectedRate != null && expectedRate !== rates[houseId]) return fail(412)
  const total = (rates[houseId] * (Date.parse(checkOut) - Date.parse(checkIn))) / 86400000
  const reference =
    'CS-' +
    Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  const row = {
    houseId,
    checkIn,
    checkOut,
    guests,
    name,
    email: email.trim(),
    note,
    reference,
    total,
    status: 'pending',
    createdAt: new Date().toISOString(),
  }
  data.bookings.unshift(row)
  if (key) retries.set(key, { row, body: JSON.stringify(input) })
  return reply(receipt(row), 201)
}

function admin(input) {
  const { action, houseId, nightlyNZD, id, reference, checkIn, checkOut, note, handled } = input
  switch (action) {
    case 'confirm':
    case 'cancel': {
      const row = data.bookings.find((v) => v.reference === reference)
      if (!row || row.status === 'cancelled' || (action === 'confirm' && row.status !== 'pending'))
        return fail(409)
      row.status = action === 'confirm' ? 'confirmed' : 'cancelled'
      break
    }
    case 'rate':
      if (
        !validHouse(houseId) ||
        !Number.isInteger(nightlyNZD) ||
        nightlyNZD < 1 ||
        nightlyNZD > 1000000
      )
        return fail(400)
      rates[houseId] = nightlyNZD
      break
    case 'block':
      if (!validHouse(houseId) || !validDates(input)) return fail(400)
      if (!available(houseId, input)) return fail(409)
      data.blocks.push({ id: ++serial, houseId, checkIn, checkOut, note: note || '' })
      break
    case 'unblock':
      data.blocks = data.blocks.filter((row) => row.id !== id)
      break
    case 'handled': {
      const row = data.inquiries.find((v) => v.id === id)
      if (!row) return fail(404)
      row.handled = handled
      break
    }
    default:
      return fail(400)
  }
  return reply({ ok: true })
}

export async function request(url, options = {}) {
  options.signal?.throwIfAborted()
  const { pathname, searchParams } = new URL(url, 'https://offline.invalid')
  const input = options.body ? JSON.parse(options.body) : {}
  switch (pathname) {
    case '/api/admin':
      return options.method === 'POST' ? admin(input) : reply(data)
    case '/api/rates':
      return reply({ rates })
    case '/api/availability': {
      const stay = Object.fromEntries(searchParams)
      if (!validDates(stay)) return fail(400)
      const list = houses
        .filter((h) => h.capacity >= Number(stay.guests) && available(h.id, stay))
        .map((h) => h.id)
      return reply({ available: list, rates })
    }
    case '/api/bookings':
      return booking(input, new Headers(options.headers).get('Idempotency-Key'))
    case '/api/lookup':
    case '/api/cancel': {
      const row = data.bookings.find(
        (v) =>
          v.reference === input.reference.trim().toUpperCase() &&
          v.email.toLowerCase() === input.email.trim().toLowerCase(),
      )
      if (!row) return fail(404)
      if (pathname === '/api/cancel') {
        if (row.checkIn <= today() || row.status === 'cancelled') return fail(404)
        row.status = 'cancelled'
      }
      const { houseId, checkIn, checkOut, guests } = row
      return reply({ ...receipt(row), houseId, checkIn, checkOut, guests })
    }
    case '/api/inquiries': {
      const { name, message, email } = input
      if (!name.trim() || !message.trim() || !validEmail(email)) return fail(400)
      data.inquiries.unshift({
        id: ++serial,
        name,
        message,
        email,
        handled: false,
        createdAt: new Date().toISOString(),
      })
      return reply({ ok: true }, 201)
    }
    default:
      return fail(404)
  }
}
