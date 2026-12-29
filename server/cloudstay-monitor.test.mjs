import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect, monitor } from '../scripts/cloudstay-monitor.mjs'
import { sharePage } from './social.mjs'

const host = 'cloudstay.co.nz'
const origin = 'https://' + host
const api = 'https://api.globalping.io/v1/measurements'
const template = '<html lang="en-NZ"><head></head><body><div id="demo-bar"></div><div id="root"></div></body></html>'

function fixture(target, path) {
  const zh = path.endsWith('?lang=zh')
  const main = target === host
  return {
    statusCode: main ? 200 : 301,
    headers: main ? { 'content-language': zh ? 'zh-CN' : 'en-NZ', 'x-robots-tag': 'noindex, nofollow' }
      : { location: origin + path },
    rawBody: main ? sharePage(template, '/', zh ? 'lang=zh' : '', origin).slice(0, 10000) : null,
    tls: { authorized: true },
  }
}

// No real requests, no guest data, no network fallback on errors.
async function simulate({ modify = () => {}, providerStatus, poll = false } = {}) {
  const calls = []
  const waits = []
  const logs = []
  const measurements = []
  async function request(url, options) {
    calls.push({ url, ...options, headers: { ...options.headers } })
    if (url === api) {
      if (providerStatus) return new Response(null, { status: providerStatus })
      const measurement = JSON.parse(options.body)
      const id = String(measurements.push(measurement))
      return Response.json({ id }, { status: 202 })
    }
    if (url.startsWith(api + '/')) {
      const n = calls.filter(c => c.url === url).length
      if (poll && n === 1) return Response.json({ status: 'in-progress' }, { headers: { etag: '"a"' } })
      if (poll && n === 2) return new Response(null, { status: 304 })
      const { target, locations } = measurements[Number(url.split('/').at(-1)) - 1]
      const results = locations.map(({ country }) => {
        const result = fixture(target, '/')
        modify(result, country, 'https://' + target + '/')
        return { probe: { country }, result }
      })
      return Response.json({ status: 'finished', target, type: 'http', results })
    }
    const { hostname, pathname, search } = new URL(url)
    const result = fixture(hostname, pathname + search)
    modify(result, 'runner', url)
    return new Response(result.rawBody, { status: result.statusCode, headers: result.headers })
  }
  const code = await monitor({ request, wait: ms => waits.push(ms), log: line => logs.push(line) })
  return { code, calls, waits, measurements, logs: logs.join('\n') }
}

test('check both locales and preserve the full path in the first redirect', async () => {
  const { calls, measurements, code, waits } = await simulate({ poll: true })
  assert.equal(code, 0)
  const direct = calls.filter(c => !c.url.startsWith(api))
  assert.deepEqual(direct.map(c => c.url), [
    origin + '/', origin + '/?lang=zh', 'https://cloudstay.nz/experiences?lang=zh',
    'https://www.cloudstay.co.nz/experiences?lang=zh', 'https://www.cloudstay.nz/experiences?lang=zh',
  ])
  assert.ok(direct.every(c => c.method === 'GET' && c.redirect === 'manual'))
  assert.equal(measurements.length, 4)
  for (const { locations, measurementOptions } of measurements) {
    assert.deepEqual(locations.map(l => l.country), ['NZ', 'AU', 'SG', 'US'])
    assert.deepEqual(measurementOptions, { protocol: 'HTTPS', request: { method: 'GET' } })
  }
  assert.equal(calls.filter(c => c.headers['if-none-match'] === '"a"').length, 8)
  assert.equal(waits.length, 12)
  assert.ok(waits.every(ms => ms >= 500))
})

test('reject fallback HTML, wrong language, missing demo safeguards and lost redirect queries', () => {
  const { headers, rawBody } = fixture(host, '/')
  assert.ok(inspect(host, '/', 200, headers, '<html></html>'))
  assert.ok(inspect(host, '/?lang=zh', 200, headers, rawBody))
  assert.ok(inspect(host, '/', 200, headers, rawBody.replace('demo-bar', '')))
  assert.ok(inspect(host, '/', 200, headers, rawBody.replace('noindex', 'index')))
  assert.ok(inspect(host, '/', 200, { ...headers, 'x-robots-tag': 'follow' }, rawBody))
  assert.ok(inspect('cloudstay.nz', '/?lang=zh', 301, { location: origin + '/' }, ''))
})

test('warn on a recovered 503 and retry only the affected check', async () => {
  let first = true
  const { code, logs, measurements, waits } = await simulate({ modify(result, place, url) {
    if (first && place === 'AU' && url === origin + '/') {
      result.statusCode = 503
      first = false
    }
  } })
  assert.equal(code, 0)
  assert.equal(measurements.length, 5)
  assert.ok(waits.includes(15000))
  assert.match(logs, /::warning::/)
  assert.match(logs, /"status":503/)
})

test('label persistent regional 503s and untrusted TLS without logging response contents', async () => {
  const { code, logs } = await simulate({ modify(result, place, url) {
    if (url !== origin + '/') return
    if (place === 'SG') {
      result.statusCode = 503
      result.rawBody = 'mock-sensitive'
      result.headers['set-cookie'] = 'mock-sensitive'
      result.headers['cf-ray'] = 'mock-sensitive'
      result.headers['x-request-id'] = 'mock-sensitive'
    }
    if (place === 'US') {
      result.tls.authorized = false
      result.headers['x-request-id'] = '87ae05e0-63a9-432f-9b1c-89a75018d482'
    }
  } })
  assert.equal(code, 1)
  assert.match(logs, /::error::Repeated failure at SG, US/)
  assert.match(logs, /"requestId":"87ae05e0-63a9-432f-9b1c-89a75018d482"/)
  assert.doesNotMatch(logs, /mock-sensitive/)
})

test('an isolated probe timeout is a warning and sustained missing coverage fails separately', async () => {
  const single = await simulate({ modify(result, place) {
    if (place === 'NZ') result.statusCode = null
  } })
  assert.equal(single.code, 0)
  assert.match(single.logs, /Partial or inconsistent/)
  const limited = await simulate({ providerStatus: 429 })
  assert.equal(limited.code, 2)
  assert.equal(limited.calls.filter(c => c.url === api).length, 1)
  assert.match(limited.logs, /coverage gap/)
  assert.doesNotMatch(limited.logs, /Repeated failure/)
})

test('fail on a repeated runner-only Chinese homepage error', async () => {
  const { code, logs } = await simulate({ modify(result, place, url) {
    if (place === 'runner' && url.endsWith('?lang=zh') && result.statusCode === 200) result.statusCode = 503
  } })
  assert.equal(code, 1)
  assert.match(logs, /::error::Repeated failure at runner for https:\/\/cloudstay.co.nz\/\?lang=zh/)
})
