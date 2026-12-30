import assert from 'node:assert/strict'
import test from 'node:test'
import { createAccess } from './access.mjs'

const token = 'x'.repeat(32)
const trusted = { CLOUDSTAY_TRUST_PROXY: '1' }
const header = 'x-cloudstay-client-ip'
const first = '192.0.2.1'
const second = '2001:db8::2'
const limited = { status: 429 }

function request(ip, peer = '127.0.0.1', headers = {}) {
  return { socket: { remoteAddress: peer }, headers: { [header]: ip, ...headers }, method: 'POST' }
}

test('trusted local proxy isolates visitors and preserves guest limits', () => {
  for (const peer of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    const authorize = createAccess(token, trusted)
    for (const [path, max] of [['inquiries', 10], ['bookings', 60], ['lookup', 30]]) {
      for (let i = 0; i < max; i++) authorize(request(first, peer), '/api/' + path)
      assert.throws(() => authorize(request(first, peer), '/api/' + path), limited)
      authorize(request(second, peer), '/api/' + path)
    }
    assert.throws(() => authorize(request(first, peer), '/api/cancel'), limited)
  }
})

test('untrusted peers and disabled proxy mode ignore all client identity headers', () => {
  for (const [peer, env] of [
    ['127.0.0.1', {}], ['::1', { CLOUDSTAY_TRUST_PROXY: 'true' }],
    ['192.0.2.9', trusted], ['::ffff:192.0.2.9', trusted], ['10.0.0.1', trusted]
  ]) {
    const authorize = createAccess(token, env)
    for (let i = 0; i < 10; i++) authorize(request(first, peer), '/api/inquiries')
    const spoof = request(second, peer, {
      'x-forwarded-for': first, 'cf-connecting-ip': first, forwarded: 'for=' + first
    })
    assert.throws(() => authorize(spoof, '/api/inquiries'), limited)
  }
})

test('missing, malformed and duplicate client headers share the peer limit', () => {
  const authorize = createAccess(token, trusted)
  for (let i = 0; i < 10; i++) authorize(request(undefined), '/api/inquiries')
  for (const value of [
    undefined, '', 'unknown', '192.0.2.1:443', '::1%eth0', '192.0.2.1, 192.0.2.2', [first, second]
  ]) {
    const spoof = request(value, '127.0.0.1', {
      'x-forwarded-for': first, 'cf-connecting-ip': second, forwarded: 'for=' + first
    })
    assert.throws(() => authorize(spoof, '/api/inquiries'), limited)
  }
  const duplicate = { ...request(first), headersDistinct: { [header]: [first, second] } }
  assert.throws(() => authorize(duplicate, '/api/inquiries'), limited)
  authorize(request(first), '/api/inquiries')
})

test('equivalent IPv6 and IPv4-mapped forms cannot split a visitor limit', () => {
  const authorize = createAccess(token, trusted)
  for (const [ip, alias] of [[first, '::ffff:c000:201'], [second, '2001:0DB8:0:0:0:0:0:2']]) {
    for (let i = 0; i < 10; i++) authorize(request(ip), '/api/inquiries')
    assert.throws(() => authorize(request(alias), '/api/inquiries'), limited)
  }
})

test('failed and authenticated admin limits stay independent for each visitor', () => {
  const authorize = createAccess(token, trusted)
  const admin = (ip, authorization) => authorize(request(ip, '::1', { authorization }), '/api/admin')
  for (let i = 0; i < 12; i++) assert.throws(() => admin(first), { status: 401 })
  assert.throws(() => admin(first), limited)
  assert.throws(() => admin(second), { status: 401 })
  const bearer = 'Bearer ' + token
  for (let i = 0; i < 240; i++) admin(first, bearer)
  assert.throws(() => admin(first, bearer), limited)
  admin(second, bearer)
  authorize(request(first, '::1'), '/api/inquiries')
})
