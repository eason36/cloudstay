import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.mjs'

const base = 'https://cloudstay.co.nz'
const path = '/experiences?lang=zh'
const en = base + '/'
const zh = en + '?lang=zh'
const ops = base + '/_cloudstay/ops'
const nz = 'https://cloudstay.nz' + path
const aliases = [nz, 'https://www.cloudstay.nz' + path, 'https://www.cloudstay.co.nz' + path]
const guards = [base, 'https://cloudstay.nz'].map(site => site + '/cloudstay-monitor-nonexistent.sqlite')
const all = [en, zh, ops, ...aliases, ...guards]
const health = {ok: true, backup: 'ok', traffic: 'ok', service: 'ok'}
const start = Math.floor(Date.now() / 1000) - 86400
function normal(url, remove = '') {
  if (url === ops) return Response.json(health)
  if (guards.includes(url)) return new Response('blocked', {status: 403, headers: {'cf-ray': 'test'}})
  if (aliases.includes(url)) return new Response(null, {status: 301, headers: {location: base + path}})
  const lang = url === en ? 'en-NZ' : 'zh-CN'
  const html = '<html lang="' + lang + '" data-search="preview"><meta name="robots" content="noindex"><p id="demo-bar">'
  return new Response(html.replace(remove, ''), {headers: {'content-language': lang, 'x-robots-tag': 'noindex'}})
}

function fixture(t) {
  const f = {calls: [], waits: [], failures: {}, writes: 0, saved: null}
  const env = {STATE: {
    async get(key, type) {
      assert.equal(key, 'cloudstay-v1')
      assert.equal(type, 'json')
      return structuredClone(f.saved)
    },
    async put(key, text) {
      assert.equal(key, 'cloudstay-v1')
      f.writes++
      f.saved = JSON.parse(text)
    }
  }}
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    f.calls.push(url)
    assert.equal(init.redirect, 'manual')
    assert.equal(init.headers.authorization, undefined)
    assert.equal(init.headers.cookie, undefined)
    assert.ok(init.signal)
    return f.failures[url] ? f.failures[url]() : normal(url)
  })
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    f.waits.push(delay)
    fn()
  })
  f.run = offset => worker.scheduled({scheduledTime: 1000 * (start + offset)}, env)
  f.read = (method = 'GET', route = '/status') =>
    worker.fetch(new Request('https://monitor.example' + route, {method}), env)
  return f
}

test('six checks per slot, two hourly guards, no duplicate or old runs', async t => {
  const f = fixture(t)
  await f.run(0)
  assert.deepEqual(f.calls.sort(), all.slice().sort())
  assert.deepEqual(f.saved, {v: 1, at: start, ok: true, issues: [], wafAt: start, opsReady: true, events: []})
  await f.run(300)
  await f.run(300)
  await f.run(0)
  assert.equal(f.calls.length, 14)
  assert.equal(f.writes, 2)
  assert.equal(f.saved.wafAt, start)
  await f.run(3600)
  assert.equal(f.calls.length, 22)
  assert.equal(f.saved.wafAt, start + 3600)
  assert.deepEqual(f.waits, [])
})

test('rechecks only failed probes once after 15 seconds and suppresses transient faults', async t => {
  const f = fixture(t)
  f.failures[zh] = () => { delete f.failures[zh]; throw Error('private') }
  f.failures[nz] = () => new Response(null, {status: 301, headers: {location: base}})
  f.failures[en] = () => normal(en, 'noindex')
  await f.run(0)
  assert.deepEqual(f.waits, [15000])
  assert.equal(f.calls.length, 11)
  assert.deepEqual(f.calls.slice(8).sort(), [zh, nz, en].sort())
  assert.deepEqual(f.saved.issues, ['en', 'nz'])
  await f.run(300)
  assert.equal(f.saved.events.length, 1)
  f.failures = {}
  await f.run(600)
  assert.deepEqual(f.saved.events, [{at: start, issues: ['en', 'nz']}, {at: start + 600, issues: []}])
  assert.equal(f.saved.ok, true)
})

test('demo marker, robots header, locale, HTTP and exact redirect status are checked', async t => {
  const f = fixture(t)
  f.failures[zh] = () => normal(zh, 'id="demo-bar"')
  f.failures[en] = () => { const r = normal(en); r.headers.delete('x-robots-tag'); return r }
  f.failures[nz] = () => new Response(null, {status: 302, headers: {location: base + path}})
  await f.run(0)
  assert.deepEqual(f.saved.issues, ['en', 'zh', 'nz'])
  f.failures = {[en]: () => normal(zh), [zh]: () => new Response(null, {status: 503})}
  await f.run(300)
  assert.deepEqual(f.saved.issues, ['en', 'zh'])
})

test('guard issues stay open until a recheck, ignore a 403 from the origin', async t => {
  const f = fixture(t)
  f.failures[guards[0]] = () => new Response('', {status: 403, headers: {'cf-ray': 'test', 'x-request-id': 'id'}})
  f.failures[guards[1]] = () => new Response('', {status: 200})
  await f.run(0)
  await f.run(300)
  assert.deepEqual(f.saved.issues, ['guard', 'guardnz'])
  assert.equal(f.saved.events.length, 1)
  f.failures = {}
  await f.run(600)
  assert.equal(f.saved.ok, true)
  assert.equal(f.saved.wafAt, start + 600)
})

test('health fields normalize to allowlisted labels; no raw output reaches KV or status', async t => {
  const f = fixture(t)
  f.failures[ops] = () => Response.json({ok: false, service: 'critical', backup: 'warning',
    traffic: 'private', visitor: 'private'}, {status: 503})
  await f.run(0)
  assert.deepEqual(f.saved.issues, ['backup-warning', 'service-critical', 'traffic-unknown'])
  f.failures[ops] = () => Response.json({...health, ok: false})
  await f.run(300)
  assert.deepEqual(f.saved.issues, ['ops'])
  assert.doesNotMatch(JSON.stringify(f.saved), /private/)
  f.saved.issues.push('private')
  f.saved.events[0].other = 'private'
  f.saved.visitor = 'private'
  const r = await f.read()
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.doesNotMatch(await r.text(), /private/)
})

test('public routes never write KV or make requests, including when empty', async t => {
  const f = fixture(t)
  for (const [verb, route, code] of [['GET', '/status', 503], ['GET', '/', 404], ['PUT', '/status', 405],
    ['POST', '/status', 405], ['GET', '/__scheduled', 404]]) {
    const r = await f.read(verb, route)
    assert.equal(r.status, code)
    assert.equal(r.headers.get('cache-control'), 'no-store')
  }
  assert.equal(f.writes, 0)
  assert.equal(f.calls.length, 0)
})

test('retains only the last 64 transitions with the latest recovery', async t => {
  const f = fixture(t)
  for (let i = 0; i < 66; i++) {
    f.failures = i % 2 === 0 ? {[en]: () => normal(en, 'preview')} : {}
    await f.run(i * 300)
  }
  const s = await (await f.read()).json()
  assert.equal(s.events.length, 64)
  assert.deepEqual(s.events[0], {at: start + 600, issues: ['en']})
  assert.deepEqual(s.events.at(-1), {at: start + 65 * 300, issues: []})
})

test('tolerate only the initial rollout 404, then alert if the status endpoint disappears', async t => {
  const f = fixture(t)
  const missing = () => new Response(null, {status: 404})
  f.failures[ops] = missing
  await f.run(0)
  assert.equal(f.saved.opsReady, false)
  assert.deepEqual(f.saved.issues, [])
  delete f.failures[ops]
  await f.run(300)
  assert.equal(f.saved.opsReady, true)
  f.failures[ops] = missing
  await f.run(600)
  assert.deepEqual(f.saved.issues, ['ops'])
})
