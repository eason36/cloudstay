import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempDisposableSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './start.mjs'

const ok = { ok: true, backup: 'ok', traffic: 'ok', service: 'ok' }
const unknown = { ok: false, backup: 'unknown', traffic: 'unknown', service: 'unknown' }
const now = () => Math.floor(Date.now() / 1000)

async function setup(t, enabled = true) {
  const tmp = mkdtempDisposableSync(join(import.meta.dirname, '.test-'))
  const root = join(tmp.path, 'public')
  mkdirSync(root)
  writeFileSync(join(root, 'index.html'), 'guest page')
  const file = join(tmp.path, 'state.json')
  const server = createApp(root, undefined, enabled ? { CLOUDSTAY_OPS_FILE: file } : {})
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    tmp.remove()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  return {
    file,
    get: (method = 'GET', path = '/_cloudstay/ops') => fetch(origin + path, { method }),
    publish(record) {
      writeFileSync(file + '.new', JSON.stringify({ at: now(), ...ok, ...record }))
      renameSync(file + '.new', file)
    },
  }
}

test('operations endpoint is opt-in and does not alter guest routes', async (t) => {
  const { get, publish } = await setup(t, false)
  publish()
  assert.equal((await get()).status, 404)
  assert.equal(await (await get('GET', '/')).text(), 'guest page')
})

test('GET and HEAD expose only fresh aggregate states with no caching or indexing', async (t) => {
  const { get, publish } = await setup(t)
  publish({ ok: false, private: 'sensitive text' })
  const res = await get('GET', '/_cloudstay/ops?file=ignored')
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), ok)
  const head = await get('HEAD')
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  for (const response of [res, head]) {
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('x-robots-tag'), 'noindex')
    assert.match(response.headers.get('content-type'), /^application\/json/)
    assert.equal(response.headers.get('content-length'), String(JSON.stringify(ok).length))
  }
  assert.equal((await get('POST')).status, 405)
  assert.equal((await get('GET', '/_cloudstay/ops/')).status, 404)
  assert.equal((await get('GET', '/state.json')).status, 404)
})

test('atomic updates propagate warnings and critical states, filtering unexpected values', async (t) => {
  const { get, publish } = await setup(t)
  for (const record of [{ backup: 'warning' }, { traffic: 'critical' }, { service: 'unknown' }]) {
    publish(record)
    const res = await get()
    assert.equal(res.status, 503)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.equal(res.headers.get('x-robots-tag'), 'noindex')
    assert.deepEqual(await res.json(), { ...ok, ...record, ok: false })
  }
  publish({ backup: 'unexpected text', traffic: ['ok'], service: { raw: 'ignored' } })
  assert.deepEqual(await (await get()).json(), unknown)
  publish()
  assert.deepEqual(await (await get()).json(), ok)
})

test('missing, invalid, future, stale, oversized or symlinked snapshots are unknown', async (t) => {
  const { get, publish, file } = await setup(t)
  async function check() {
    const res = await get()
    assert.equal(res.status, 503)
    assert.deepEqual(await res.json(), unknown)
  }
  await check()
  const head = await get('HEAD')
  assert.equal(head.status, 503)
  assert.equal(await head.text(), '')
  for (const at of [undefined, null, String(now()), now() * 1000, now() + 30, now() - 301]) {
    publish({ at })
    await check()
  }
  writeFileSync(file, 'invalid JSON')
  await check()
  publish({ padding: 'x'.repeat(8192) })
  await check()
  publish()
  renameSync(file, file + '.copy')
  symlinkSync(file + '.copy', file)
  await check()
})
