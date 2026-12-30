import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import {
  existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, readdirSync, statSync,
  symlinkSync, truncateSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { installAccessLog } from './access-log.mjs'
import { accessLogDirectory, createApp } from './start.mjs'

const file = (directory, day) => join(directory, 'cloudstay-access-' + day + '.jsonl')
const rows = (path) => readFileSync(path, 'utf8').split('\n').slice(0, -1).map(JSON.parse)

function fixture(t) {
  const temp = mkdtempDisposableSync(join(import.meta.dirname, '.test-'))
  const root = join(temp.path, 'dist')
  mkdirSync(root)
  writeFileSync(join(root, 'index.html'), '<title>Cloudstay</title>')
  t.after(() => temp.remove())
  return { root, logs: join(temp.path, 'logs') }
}

function recorder(root, logs) {
  const server = new EventEmitter()
  const flush = installAccessLog(server, root, logs)
  function record(aborted = false) {
    const response = Object.assign(new EventEmitter(), {
      setHeader() {}, headersSent: !aborted, writableFinished: !aborted, statusCode: 200,
    })
    server.emit('request', { method: 'GET', url: '/' }, response)
    response.emit('close')
  }
  return { record, flush, stop: () => server.emit('close') }
}

test('only the Cloudstay state directory opts in by default, with an explicit override or opt-out', () => {
  const config = { STATE_DIRECTORY: '/var/lib/cloudstay' }
  assert.equal(accessLogDirectory(config), '/var/lib/cloudstay/access-logs')
  assert.equal(accessLogDirectory({ ...config, CLOUDSTAY_ACCESS_LOG_DIR: '' }), '')
  assert.equal(accessLogDirectory({ ...config, CLOUDSTAY_ACCESS_LOG_DIR: '/other' }), '/other')
  for (const state of [undefined, '/var/lib/another', '/var/lib/cloudstay-test', '/var/lib/cloudstay:/other']) {
    assert.equal(accessLogDirectory({ STATE_DIRECTORY: state }), undefined)
  }
})

test('HTTP logs correlate status and timing without recording client data', async (t) => {
  const { root, logs } = fixture(t)
  const api = (req, res) => res.writeHead(req.method === 'POST' ? 503 : 401).end()
  const server = createApp(root, api, { CLOUDSTAY_ACCESS_LOG_DIR: logs })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const expected = new Map()
  try {
    for (const [path, route, status, method = 'GET'] of [
      ['/?lang=zh&email=private', '/', 200],
      ['/index.html', '/index.html', 308],
      ['/assets/private.js', 'asset', 404],
      ['/private', 'other', 404],
      ['/_cloudstay/ops?private', '/_cloudstay/ops', 404],
      ['/api/private', 'other-api', 401],
      ['/api/bookings', '/api/bookings', 503, 'POST'],
    ]) {
      const response = await fetch(base + path, {
        method, redirect: 'manual', body: method === 'POST' ? 'private' : undefined,
        headers: {
          Cookie: 'private', Authorization: 'Bearer private', 'X-Request-Id': 'private',
          'X-Forwarded-For': '192.0.2.1', Referer: 'https://private.invalid/',
        },
      })
      await response.text()
      assert.equal(response.status, status)
      const id = response.headers.get('x-request-id')
      assert.match(id, /^[0-9a-f-]{36}$/)
      assert.ok(!expected.has(id))
      expected.set(id, { route, status, method })
    }
    // Responses do not wait for writes to disk.
    let lines = []
    for (let i = 0; i < 100; i++) {
      await delay(10)
      if (!existsSync(logs)) continue
      lines = readdirSync(logs).flatMap((name) => rows(join(logs, name)))
      if (lines.length === expected.size) break
    }
    assert.equal(lines.length, expected.size)
    assert.doesNotMatch(JSON.stringify(lines), /private|192\.0\.2\.1|127\.0\.0\.1|lang=|email=/)
    for (const { time, requestId, durationMs, aborted, ...fields } of lines) {
      assert.equal(new Date(time).toISOString(), time)
      assert.ok(Number.isInteger(durationMs) && durationMs >= 0)
      assert.equal(aborted, false)
      assert.deepEqual(fields, expected.get(requestId))
      expected.delete(requestId)
    }
    assert.equal(expected.size, 0)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('startup and midnight prune only own regular files beyond 30 UTC dates', async (t) => {
  const { root, logs } = fixture(t)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse('2027-01-01T23:59:59Z') })
  mkdirSync(logs)
  const keep = ['bookings.sqlite', 'other-2026-01-01.jsonl', 'cloudstay-access-2026-02-30.jsonl']
  for (const name of keep) writeFileSync(join(logs, name), 'preserve')
  symlinkSync(join(logs, 'bookings.sqlite'), file(logs, '2026-01-01'))
  for (const day of ['2026-12-02', '2026-12-03', '2026-12-04']) writeFileSync(file(logs, day), '')
  const { record, flush, stop } = recorder(root, logs)
  record()
  await flush()
  assert.ok(!existsSync(file(logs, '2026-12-02')))
  assert.ok(existsSync(file(logs, '2026-12-03')))
  assert.equal(statSync(file(logs, '2027-01-01')).mode & 0o777, 0o600)
  t.mock.timers.tick(1000)
  await flush()
  assert.ok(!existsSync(file(logs, '2026-12-03')))
  assert.ok(existsSync(file(logs, '2026-12-04')))
  assert.ok(existsSync(file(logs, '2026-01-01')))
  for (const name of keep) assert.equal(readFileSync(join(logs, name), 'utf8'), 'preserve')
  record(true)
  await flush()
  stop()
  const [entry] = rows(file(logs, '2027-01-02'))
  assert.equal(entry.aborted, true)
  assert.equal(entry.status, null)
})

test('a restart respects the daily byte cap and the next UTC date can log again', async (t) => {
  const { root, logs } = fixture(t)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse('2026-12-29T23:59:59Z') })
  const warning = t.mock.method(console, 'warn', () => {})
  mkdirSync(logs)
  const path = file(logs, '2026-12-29')
  writeFileSync(path, '', { mode: 0o600 })
  const cap = 16 * 1024 * 1024
  truncateSync(path, cap - 10)
  const { record, flush, stop } = recorder(root, logs)
  for (let i = 0; i < 12; i++) record()
  await flush()
  assert.equal(statSync(path).size, cap - 10)
  assert.equal(warning.mock.callCount(), 1)
  t.mock.timers.tick(1000)
  record()
  await flush()
  stop()
  assert.equal(rows(file(logs, '2026-12-30')).length, 1)
})

test('overload drops excess records, bounds warnings and recovers when the backlog clears', async (t) => {
  const { root, logs } = fixture(t)
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T18:31:00Z') })
  const warning = t.mock.method(console, 'warn', () => {})
  const { record, flush, stop } = recorder(root, logs)
  await flush()
  for (let i = 0; i < 600; i++) record()
  await flush()
  record()
  await flush()
  stop()
  const entries = rows(file(logs, '2026-12-29'))
  assert.equal(warning.mock.callCount(), 1)
  assert.equal(entries.length, 513)
  assert.equal(new Set(entries.map((entry) => entry.requestId)).size, entries.length)
})

test('logging defaults off and never follows a redirected log or fails a response', async (t) => {
  const { root, logs } = fixture(t)
  t.mock.method(console, 'warn', () => {})
  for (const dir of [undefined, 'logs', root, join(root, 'logs')]) {
    const server = createApp(root, undefined, { CLOUDSTAY_ACCESS_LOG_DIR: dir })
    assert.equal(server.listenerCount('request'), 1)
  }
  mkdirSync(logs)
  const target = join(root, 'index.html')
  const blocked = join(logs, 'a-file')
  writeFileSync(blocked, '')
  symlinkSync(target, file(logs, new Date().toISOString().slice(0, 10)))
  const link = join(logs, 'redirect')
  symlinkSync(root, link)
  for (const dir of [blocked, logs, link, join(link, 'nested')]) {
    const { record, flush, stop } = recorder(root, dir)
    record()
    await flush()
    stop()
  }
  assert.deepEqual(readdirSync(join(root, 'nested')), [])
  assert.equal(readFileSync(target, 'utf8'), '<title>Cloudstay</title>')
})
