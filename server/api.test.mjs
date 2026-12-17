import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { createApi, openBookings } from './api.mjs'
import { createApp } from './start.mjs'

const rates = { lake: 680, ridge: 880, pine: 480 }
const stay = { checkIn: '2027-09-25', checkOut: '2027-09-28', guests: 2 }
const booking = { ...stay, houseId: 'lake', name: '林 小月', email: 'guest@example.org' }

async function setup(t, token = '') {
  const dir = mkdtempDisposableSync(join(import.meta.dirname, '.test-'))
  const root = join(dir.path, 'dist')
  mkdirSync(root)
  writeFileSync(join(root, 'index.html'), '<title>Cloudstay</title>')
  const file = join(dir.path, 'bookings.sqlite')
  const db = openBookings(file)
  const now = () => new Date('2027-09-23T13:00:00Z') // September 24 in Tekapo
  const server = createApp(root, createApi(db, now, token))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    dir.remove()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const request = (path, init) => fetch(`http://127.0.0.1:${server.address().port}${path}`, init)
  const search = (overrides) =>
    request('/api/availability?' + new URLSearchParams({ ...stay, ...overrides }))
  const submit = (overrides, key) =>
    request('/api/bookings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(key === undefined ? {} : { 'Idempotency-Key': key }),
      },
      body: JSON.stringify({ ...booking, ...overrides }),
    })
  const post = (route, data, headers = {}) =>
    request('/api/' + route, {
      method: 'POST',
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', ...headers },
    })
  const admin = (data) => {
    const headers = { authorization: 'Bearer ' + token }
    return data ? post('admin', data, headers) : request('/api/admin', { headers })
  }
  return { request, search, submit, file, root, post, admin }
}

test('concurrent retries return one receipt and never disclose it for altered requests', async (t) => {
  const { submit, file } = await setup(t)
  const key = 'a'.repeat(32)
  assert.equal((await submit({}, 'short')).status, 400)
  const results = await Promise.all([submit({}, key), submit({}, key)])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201])
  const [first, second] = await Promise.all(results.map((r) => r.json()))
  assert.deepEqual(first, second)
  assert.deepEqual(Object.keys(first).sort(), ['reference', 'status', 'total'])
  for (const change of [{ email: 'other@example.org' }, { note: 'other' }, { houseId: 'ridge' }]) {
    const mismatch = await submit(change, key)
    assert.equal(mismatch.status, 422)
    assert.deepEqual(Object.keys(await mismatch.json()), ['error'])
  }
  assert.equal((await submit({}, 'b'.repeat(32))).status, 409)
  const db = openBookings(file)
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM bookings').get().n, 1)
    db.prepare("UPDATE bookings SET status='cancelled' WHERE reference=?").run(first.reference)
    const replay = await submit({}, key)
    assert.equal(replay.status, 200)
    assert.deepEqual(await replay.json(), { ...first, status: 'cancelled' })
    assert.equal((await submit({}, 'b'.repeat(32))).status, 201)
  } finally {
    db.close()
  }
})

test('adding retry support preserves legacy bookings and their availability', async (t) => {
  const { submit, file, search } = await setup(t)
  const original = await (await submit()).json()
  // Reproduce the previous schema in this test's disposable database.
  const legacy = new DatabaseSync(file)
  legacy.exec('DROP TABLE booking_requests')
  legacy.close()
  const upgraded = openBookings(file)
  try {
    assert.equal(upgraded.prepare('SELECT reference FROM bookings').get().reference, original.reference)
    assert.deepEqual(await (await search()).json(), { rates, available: ['ridge', 'pine'] })
    const submitNext = () => submit({ houseId: 'ridge' }, 'c'.repeat(32))
    assert.equal((await submitNext()).status, 201)
    assert.equal((await submitNext()).status, 200)
  } finally {
    upgraded.close()
  }
})

test('search filters by capacity and uses Pacific/Auckland for today', async (t) => {
  const { search } = await setup(t)
  assert.deepEqual(await (await search()).json(), { rates, available: ['lake', 'ridge', 'pine'] })
  assert.deepEqual(await (await search({ guests: 3 })).json(), {
    rates,
    available: ['lake', 'ridge'],
  })
  assert.deepEqual(await (await search({ guests: 6 })).json(), { rates, available: ['ridge'] })
  assert.equal((await search({ checkIn: '2027-09-23' })).status, 400)
  assert.equal((await search({ checkIn: '2027-09-24' })).status, 200)
})

test('stores a pending request and calculates prices across DST on the server', async (t) => {
  const { submit, search, file } = await setup(t)
  const res = await submit({ total: 1, status: 'confirmed', note: 'Lake view' })
  assert.equal(res.status, 201)
  const result = await res.json()
  assert.match(result.reference, /^CS-[0-9A-F]{12}$/)
  assert.deepEqual(result, { reference: result.reference, status: 'pending', total: 2040 })
  const reader = new DatabaseSync(file, { readOnly: true })
  try {
    const row = reader.prepare('SELECT * FROM bookings WHERE reference = ?').get(result.reference)
    assert.equal(row.name, booking.name)
    assert.equal(row.note, 'Lake view')
    assert.equal(row.status, 'pending')
    assert.equal(row.total_nzd, 2040)
  } finally {
    reader.close()
  }
  assert.deepEqual(await (await search()).json(), { rates, available: ['ridge', 'pine'] })
  assert.equal((await (await submit({ houseId: 'ridge' })).json()).total, 2640)
  assert.equal((await (await submit({ houseId: 'pine' })).json()).total, 1440)
  assert.deepEqual(await (await search()).json(), { rates, available: [] })
})

test('only one concurrent request wins, all overlaps conflict, same-day turnover is allowed', async (t) => {
  const { submit, search } = await setup(t)
  const attempts = await Promise.all([submit(), submit()])
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409])
  for (const [start, end] of [
    [24, 26],
    [27, 29],
    [26, 27],
    [24, 29],
  ]) {
    const dates = { checkIn: `2027-09-${start}`, checkOut: `2027-09-${end}` }
    assert.equal((await submit(dates)).status, 409)
    assert.deepEqual(await (await search(dates)).json(), { rates, available: ['ridge', 'pine'] })
  }
  assert.equal((await submit({ checkIn: '2027-09-24', checkOut: stay.checkIn })).status, 201)
  assert.equal((await submit({ checkIn: stay.checkOut, checkOut: '2027-09-29' })).status, 201)
})

test('rejects invalid dates, contact information, guest counts and unknown inventory', async (t) => {
  const { submit, search } = await setup(t)
  for (const overrides of [
    { guests: 0 },
    { guests: 1.5 },
    { guests: '2' },
    { guests: 7 },
    { guests: 5 },
    { checkIn: '2027-09-23' },
    { checkOut: stay.checkIn },
    { checkOut: '2027-09-31' },
    { checkOut: '2027-09-24' },
    { checkIn: 'invalid' },
    { houseId: 'other' },
    { email: 'bad' },
    { name: ' ' },
    { note: 'a'.repeat(1001) },
  ]) {
    const res = await submit(overrides)
    assert.equal(res.status, 400)
    assert.equal(typeof (await res.json()).error, 'string')
  }
  assert.deepEqual(await (await search()).json(), { rates, available: ['lake', 'ridge', 'pine'] })
})

test('serves the app without exposing the database and rejects unsupported API requests', async (t) => {
  const { request, submit } = await setup(t)
  assert.equal(await (await request('/')).text(), '<title>Cloudstay</title>')
  assert.equal((await request('/%2e%2e%2fbookings.sqlite')).status, 404)
  assert.equal((await request('/api/missing')).status, 404)
  assert.equal((await request('/api/bookings')).status, 405)
  assert.equal((await request('/api/bookings', { method: 'POST', body: 'test' })).status, 415)
  assert.equal(
    (
      await request('/api/bookings', {
        method: 'POST',
        body: '{',
        headers: { 'Content-Type': 'application/json' },
      })
    ).status,
    400,
  )
  assert.equal((await submit({ note: 'a'.repeat(17000) })).status, 413)
})

test('local CLI limits guest details to show and never revives cancelled bookings', async (t) => {
  const { submit, search, file } = await setup(t)
  const run = (...args) =>
    spawnSync(process.execPath, [join(import.meta.dirname, 'manage.mjs'), ...args], {
      env: { CLOUDSTAY_DB: file },
      encoding: 'utf8',
    })
  const manage = (...args) => {
    const result = run(...args)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  const { reference } = await (await submit({ note: 'Private' })).json()
  const summary = {
    reference,
    house_id: 'lake',
    check_in: stay.checkIn,
    check_out: stay.checkOut,
    total_nzd: 2040,
    status: 'pending',
  }
  assert.deepEqual(manage('list'), [summary])
  assert.deepEqual(manage(), [summary])
  assert.equal(manage('show', reference).email, booking.email)
  assert.equal(run('cancel', reference, 'extra').status, 1)
  assert.equal(run('delete', reference).status, 1)
  assert.equal(run('show', 'bad-reference').status, 1)
  assert.deepEqual(manage('confirm', reference), { reference, status: 'confirmed' })
  assert.deepEqual(manage('list'), [])
  assert.equal(run('confirm', reference).status, 1)
  assert.equal((await submit()).status, 409)
  assert.deepEqual(manage('cancel', reference), { reference, status: 'cancelled' })
  assert.deepEqual(await (await search()).json(), { rates, available: ['lake', 'ridge', 'pine'] })
  const next = await (await submit()).json()
  assert.equal(next.status, 'pending')
  assert.equal(run('confirm', reference).status, 1)
  assert.equal(run('cancel', reference).status, 1)
  assert.equal(manage('show', reference).status, 'cancelled')
  assert.equal(manage('cancel', next.reference).status, 'cancelled')
  assert.deepEqual(manage('list'), [])
})

const createToken = () => randomBytes(24).toString('hex')

test('guest lookup and cancellation require both credentials and expose no guest details', async (t) => {
  const { submit, post, admin, search } = await setup(t, createToken())
  const { reference } = await (await submit({ note: 'Private' })).json()
  const credentials = { reference, email: booking.email }
  const summary = { ...stay, reference, houseId: 'lake', status: 'pending', total: 2040 }
  const result = await post('lookup', {
    reference: reference.toLowerCase(),
    email: ' GUEST@EXAMPLE.ORG ',
  })
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await result.json(), summary)
  const denied = await (await post('lookup', {})).json()
  for (const route of ['lookup', 'cancel']) {
    for (const bad of [
      { reference },
      { ...credentials, reference: 'CS-000000000000' },
      { ...credentials, email: 'wrong@example.org' },
    ]) {
      const response = await post(route, bad)
      assert.equal(response.status, 404)
      assert.deepEqual(await response.json(), denied)
    }
  }
  assert.equal((await admin({ action: 'confirm', reference })).status, 200)
  assert.equal((await admin({ action: 'confirm', reference })).status, 409)
  assert.deepEqual(await (await post('cancel', credentials)).json(), {
    ...summary,
    status: 'cancelled',
  })
  assert.equal((await post('cancel', credentials)).status, 404)
  assert.equal((await admin({ action: 'confirm', reference })).status, 409)
  assert.deepEqual((await (await search()).json()).available, ['lake', 'ridge', 'pine'])
  const next = await (await submit()).json()
  assert.equal((await post('cancel', { ...credentials, reference: next.reference })).status, 200)
})

test('guest cancellations close at Auckland midnight on arrival day', async (t) => {
  const { submit, post, admin } = await setup(t, createToken())
  const { reference } = await (await submit({ checkIn: '2027-09-24' })).json()
  const credentials = { reference, email: booking.email }
  assert.equal((await post('cancel', credentials)).status, 404)
  assert.equal((await post('lookup', credentials)).status, 200)
  assert.equal((await admin({ action: 'confirm', reference })).status, 200)
  assert.equal((await post('cancel', credentials)).status, 404)
  assert.equal((await post('lookup', credentials)).status, 200)
  assert.equal((await admin({ action: 'cancel', reference })).status, 200)
})

test('admin authorization is fail-closed, throttled and kept separate from guest traffic', async (t) => {
  for (const token of ['', 'x'.repeat(31)]) {
    const { admin } = await setup(t, token)
    assert.equal((await admin()).status, 503)
    assert.equal((await admin({ action: 'confirm' })).status, 503)
  }
  const token = createToken()
  const { request, post, admin } = await setup(t, token)
  assert.equal((await request('/api/admin?token=' + token)).status, 401)
  assert.equal((await post('admin', { action: 'rate', houseId: 'lake', nightlyNZD: 1 })).status, 401)
  for (let i = 0; i < 10; i++) {
    const res = await request('/api/admin', {
      headers: { authorization: 'Bearer ' + createToken() },
    })
    assert.equal(res.status, 401)
  }
  const blocked = await request('/api/admin')
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '60')
  assert.equal((await admin()).status, 200)
  for (let i = 0; i < 30; i++) assert.equal((await post('lookup', {})).status, 404)
  assert.equal((await post('cancel', {})).status, 429)
  assert.deepEqual(await (await admin()).json(), { rates, bookings: [], inquiries: [], blocks: [] })
})

test('rates apply to new bookings, never silently change quotes or reprice a retry', async (t) => {
  const { request, submit, admin, search } = await setup(t, createToken())
  const key = 'x'.repeat(32)
  const initial = await (await submit({ expectedRate: 680 }, key)).json()
  const rate = { action: 'rate', houseId: 'lake', nightlyNZD: 745 }
  for (const nightlyNZD of [0, -1, 1000001, 0.5, '680']) {
    assert.equal((await admin({ ...rate, nightlyNZD })).status, 400)
  }
  assert.equal((await admin({ ...rate, houseId: 'unknown' })).status, 400)
  assert.deepEqual(await (await admin(rate)).json(), { ok: true })
  const updated = { ...rates, lake: 745 }
  assert.deepEqual(await (await request('/api/rates')).json(), { rates: updated })
  assert.deepEqual((await (await search()).json()).rates, updated)
  assert.deepEqual(await (await submit({ expectedRate: 680 }, key)).json(), initial)
  const next = { checkIn: '2027-09-28', checkOut: '2027-09-30' }
  assert.equal((await submit({ ...next, expectedRate: 680 })).status, 412)
  assert.equal((await (await submit({ ...next, expectedRate: 745 })).json()).total, 1490)
  const dashboard = await (await admin()).json()
  assert.deepEqual(dashboard.rates, updated)
  const row = dashboard.bookings.find((b) => b.reference === initial.reference)
  assert.deepEqual(row, { ...booking, ...initial, note: '', createdAt: row.createdAt })
  assert.equal(new Date(row.createdAt).toISOString().slice(0, 19), row.createdAt.slice(0, 19))
  assert.equal(row.total, 2040)
})

test('calendar blocks prevent overlapping stays or blocks and allow same-day turnover', async (t) => {
  const { admin, submit, search } = await setup(t, createToken())
  const block = {
    action: 'block',
    houseId: 'lake',
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    note: 'Repair',
  }
  for (const invalid of [
    { houseId: 'unknown' },
    { checkIn: '2027-09-23' },
    { checkOut: stay.checkIn },
    { note: 7 },
  ]) {
    assert.equal((await admin({ ...block, ...invalid })).status, 400)
  }
  assert.equal((await admin(block)).status, 200)
  assert.equal((await admin(block)).status, 409)
  assert.equal((await submit()).status, 409)
  assert.equal((await submit({}, 'z'.repeat(32))).status, 409)
  assert.deepEqual((await (await search()).json()).available, ['ridge', 'pine'])
  assert.equal((await submit({ checkIn: stay.checkOut, checkOut: '2027-09-29' })).status, 201)
  const { blocks } = await (await admin()).json()
  assert.deepEqual(blocks, [
    {
      id: blocks[0].id,
      houseId: 'lake',
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      note: 'Repair',
    },
  ])
  assert.equal((await admin({ action: 'unblock', id: blocks[0].id })).status, 200)
  assert.equal((await admin({ action: 'unblock', id: blocks[0].id })).status, 409)
  assert.equal((await submit()).status, 201)
  assert.equal((await admin(block)).status, 409)
  const parallel = await Promise.all([admin({ ...block, houseId: 'pine' }), submit({ houseId: 'pine' })])
  assert.equal(parallel.filter((r) => r.status === 409).length, 1)
  assert.equal(parallel.filter((r) => r.ok).length, 1)
})

test('inquiries validate contact details and can only be marked handled by an administrator', async (t) => {
  const { admin, post, request } = await setup(t, createToken())
  const inquiry = { name: '王', email: 'test@example.org', message: 'Can we check in late?' }
  for (const invalid of [
    { name: '  ' },
    { email: [] },
    { message: ' ' },
    { message: 'a'.repeat(2001) },
  ]) {
    assert.equal((await post('inquiries', { ...inquiry, ...invalid })).status, 400)
  }
  assert.equal((await request('/api/inquiries')).status, 405)
  assert.equal((await post('inquiries', inquiry)).status, 201)
  const { inquiries } = await (await admin()).json()
  const { id, createdAt } = inquiries[0]
  assert.deepEqual(inquiries, [{ ...inquiry, id, createdAt, handled: false }])
  const update = { action: 'handled', id, handled: true }
  assert.equal((await post('admin', update)).status, 401)
  assert.equal((await admin({ ...update, handled: 'true' })).status, 400)
  for (const handled of [true, false]) {
    assert.equal((await admin({ ...update, handled })).status, 200)
    assert.equal((await (await admin()).json()).inquiries[0].handled, handled)
  }
})

test('direct page links keep their HTTP status and do not publish the design proposal', async (t) => {
  const { request } = await setup(t)
  for (const path of [
    '/residences/ridge',
    '/stay',
    '/admin',
    '/experiences',
    '/contact',
    '/privacy',
    '/terms',
    '/faq',
    '/story',
  ]) {
    assert.equal((await request(path + '?lang=zh')).status, 200)
  }
  for (const path of ['/residences/missing', '/404', '/styles.html', '/design/styles.html']) {
    assert.equal((await request(path)).status, 404)
  }
})

test('MP4 playback supports metadata, range probes, suffixes and seeking', async (t) => {
  const { request, root } = await setup(t)
  writeFileSync(join(root, 'film.mp4'), 'abcdefghij')
  const info = await request('/film.mp4', { method: 'HEAD' })
  assert.equal(info.headers.get('content-type'), 'video/mp4')
  assert.equal(info.headers.get('accept-ranges'), 'bytes')
  assert.equal(info.headers.get('content-length'), '10')
  assert.equal(await info.text(), '')
  assert.equal(await (await request('/film.mp4')).text(), 'abcdefghij')
  for (const [range, contentRange, expected] of [
    ['0-1', '0-1', 'ab'],
    ['5-', '5-9', 'fghij'],
    ['-4', '6-9', 'ghij'],
    ['7-110', '7-9', 'hij'],
  ]) {
    const res = await request('/film.mp4', { headers: { Range: 'bytes=' + range } })
    assert.equal(res.status, 206)
    assert.equal(res.headers.get('content-range'), 'bytes ' + contentRange + '/10')
    assert.equal(await res.text(), expected)
  }
  const invalid = await request('/film.mp4', { headers: { Range: 'bytes=10-' } })
  assert.equal(invalid.status, 416)
  assert.equal(invalid.headers.get('content-range'), 'bytes */10')
})
