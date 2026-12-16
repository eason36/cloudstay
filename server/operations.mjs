import { houses } from '../houses.mjs'
import { RequestError } from './access.mjs'

const maxGuests = Math.max(...houses.map((house) => house.capacity))

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value)
}

function validateDates({ checkIn, checkOut }, today) {
  if (!isDate(checkIn) || !isDate(checkOut) || checkIn < today || checkOut <= checkIn) {
    throw new RequestError(
      400,
      'Choose a valid check-in date from today and a later check-out date.',
    )
  }
}

export function validateStay(input, today) {
  validateDates(input, today)
  if (!Number.isInteger(input.guests) || input.guests < 1 || input.guests > maxGuests) {
    throw new RequestError(400, `Choose between 1 and ${maxGuests} guests.`)
  }
}

function validateHouse(id) {
  if (!houses.some((h) => h.id === id)) throw new RequestError(400, 'Unknown house.')
}

function validateNote(note) {
  if (typeof note !== 'string' || note.length > 1000)
    throw new RequestError(400, 'Check your note.')
}

export function validateContact({ name, email, note = '' }) {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100 ||
    typeof email !== 'string' ||
    email.trim().length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    throw new RequestError(400, 'Check your name and email address.')
  }
  validateNote(note)
}

// No external work or awaits inside these transactions. BEGIN IMMEDIATE serializes
// booking, price and calendar writes, even across independent server processes.
export function transact(db, operation, write = true) {
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const result = operation()
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}

export function setupOperations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rates (
      house_id TEXT PRIMARY KEY NOT NULL,
      nightly_nzd INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      house_id TEXT NOT NULL,
      check_in TEXT NOT NULL,
      check_out TEXT NOT NULL,
      note TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS block_dates ON blocks (house_id, check_in, check_out);
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      handled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
}

const dates = 'house_id AS houseId, check_in AS checkIn, check_out AS checkOut'
const summary = `reference, ${dates}, guests, total_nzd AS total, status`
const created = "strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS createdAt"

export function operations(db, today) {
  // Both reservations and maintenance blocks are half-open date ranges.
  const conflict = db.prepare(`
    SELECT 1 FROM bookings WHERE house_id = $house AND status IN ('pending','confirmed')
      AND check_in < $departure AND check_out > $arrival
    UNION ALL
    SELECT 1 FROM blocks WHERE house_id = $house
      AND check_in < $departure AND check_out > $arrival LIMIT 1
  `)
  function busy(house, arrival, departure) {
    return Boolean(conflict.get({ house, arrival, departure }))
  }

  const defaultRates = Object.fromEntries(houses.map((h) => [h.id, h.nightlyNZD]))
  const prices = db.prepare('SELECT house_id, nightly_nzd FROM rates')
  function rates() {
    const current = { ...defaultRates }
    for (const row of prices.all()) current[row.house_id] = row.nightly_nzd
    return current
  }

  function inquiry({ name, email, message }) {
    validateContact({ name, email })
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      throw new RequestError(400, 'Check your message.')
    }
    db.prepare('INSERT INTO inquiries(name,email,message) VALUES (?,?,?)').run(
      name.trim(),
      email.trim(),
      message.trim(),
    )
  }

  const credentials = 'reference = ? AND email = ? COLLATE NOCASE'
  const lookup = db.prepare(`SELECT ${summary} FROM bookings WHERE ${credentials}`)
  const cancel = db.prepare(`
    UPDATE bookings SET status = 'cancelled'
    WHERE ${credentials} AND status IN ('pending','confirmed') AND check_in > ?
    RETURNING ${summary}
  `)
  function guest({ reference, email }, cancelling) {
    const ref = typeof reference === 'string' ? reference.trim().toUpperCase() : ''
    const contact = typeof email === 'string' ? email.trim() : ''
    const row = cancelling ? cancel.get(ref, contact, today()) : lookup.get(ref, contact)
    if (!row) throw new RequestError(404, 'Booking unavailable for this request.')
    return row
  }

  function dashboard() {
    return transact(
      db,
      () => ({
        bookings: db
          .prepare(
            `SELECT ${summary}, name, email, note, ${created}
        FROM bookings ORDER BY created_at DESC, rowid DESC`,
          )
          .all(),
        blocks: db.prepare(`SELECT id, ${dates}, note FROM blocks ORDER BY check_in, id`).all(),
        rates: rates(),
        inquiries: db
          .prepare(
            `SELECT id, name, email, message, ${created}, handled
        FROM inquiries ORDER BY id DESC`,
          )
          .all()
          .map((row) => ({ ...row, handled: Boolean(row.handled) })),
      }),
      false,
    )
  }

  function manage(input) {
    const {
      action,
      reference,
      id,
      houseId,
      nightlyNZD,
      checkIn,
      checkOut,
      note = '',
      handled,
    } = input
    if (action === 'confirm' || action === 'cancel') {
      if (typeof reference !== 'string')
        throw new RequestError(400, 'Expected a booking reference.')
      const update =
        action === 'confirm'
          ? "UPDATE bookings SET status='confirmed' WHERE reference=? AND status='pending'"
          : "UPDATE bookings SET status='cancelled' WHERE reference=? AND status IN ('pending','confirmed')"
      if (!db.prepare(update).run(reference).changes)
        throw new RequestError(409, 'Booking cannot be changed.')
    } else if (action === 'rate') {
      validateHouse(houseId)
      if (!Number.isInteger(nightlyNZD) || nightlyNZD < 1 || nightlyNZD > 1000000) {
        throw new RequestError(400, 'Choose a whole nightly rate between 1 and 1000000 NZD.')
      }
      db.prepare(
        `INSERT INTO rates(house_id,nightly_nzd) VALUES(?,?)
        ON CONFLICT(house_id) DO UPDATE SET nightly_nzd=excluded.nightly_nzd`,
      ).run(houseId, nightlyNZD)
    } else if (action === 'block') {
      validateHouse(houseId)
      validateDates(input, today())
      validateNote(note)
      transact(db, () => {
        if (busy(houseId, checkIn, checkOut)) throw new RequestError(409, 'Dates unavailable.')
        db.prepare('INSERT INTO blocks(house_id,check_in,check_out,note) VALUES(?,?,?,?)').run(
          houseId,
          checkIn,
          checkOut,
          note.trim(),
        )
      })
    } else if (action === 'unblock' || action === 'handled') {
      if (!Number.isSafeInteger(id) || id < 1) throw new RequestError(400, 'Invalid record ID.')
      if (action === 'handled' && typeof handled !== 'boolean')
        throw new RequestError(400, 'Expected a boolean.')
      const result =
        action === 'unblock'
          ? db.prepare('DELETE FROM blocks WHERE id=?').run(id)
          : db.prepare('UPDATE inquiries SET handled=? WHERE id=?').run(Number(handled), id)
      if (!result.changes) throw new RequestError(409, 'Record unavailable.')
    } else {
      throw new RequestError(400, 'Unknown action.')
    }
  }

  return { busy, rates, inquiry, guest, dashboard, manage }
}
