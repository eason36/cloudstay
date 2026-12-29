import { setTimeout as sleep } from 'node:timers/promises'

const primary = 'cloudstay.co.nz'
const hosts = [primary, 'cloudstay.nz', 'www.cloudstay.co.nz', 'www.cloudstay.nz']
const countries = ['NZ', 'AU', 'SG', 'US']
const api = 'https://api.globalping.io/v1/measurements'
const agent = 'CloudstayMonitor/1.0 (+https://github.com/eason36/cloudstay)'

// Check the first response only. A working homepage must not hide a bad redirect.
export function inspect(host, path, status, headers, html) {
  if (host !== primary) {
    if (status !== 301) return 'expected 301'
    return headers.location === 'https://' + primary + path ? '' : 'incorrect destination'
  }
  if (status !== 200) return 'expected 200'
  const locale = path === '/?lang=zh' ? 'zh-CN' : 'en-NZ'
  if (headers['content-language'] !== locale || !html.includes('<html lang="' + locale + '"')) return 'wrong locale'
  if (!html.includes('id="demo-bar"') || !html.includes('data-search="preview"')) return 'missing demo'
  if (!html.includes('name="robots" content="noindex"') ||
      !/\bnoindex\b/i.test(headers['x-robots-tag'] || '')) return 'missing noindex'
  return ''
}

// Allow only fixed labels, numbers and validated edge and origin IDs. Never log raw responses.
function observed(host, path, location, { statusCode, headers = {}, rawBody, timings, tls }) {
  if (!Number.isInteger(statusCode)) return { location, issue: 'network' }
  const issue = !tls?.authorized ? 'unverified TLS' : inspect(host, path, statusCode, headers, rawBody || '')
  const sample = { location, status: statusCode, issue }
  if (Number.isFinite(timings?.total)) sample.ms = Math.round(timings.total)
  const ray = headers['cf-ray']
  const id = headers['x-request-id']
  if (typeof ray === 'string' && /^[0-9a-f]{12,32}-[A-Z]{3}$/.test(ray)) sample.ray = ray
  if (typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    sample.requestId = id
  }
  return sample
}

async function direct(host, path, request) {
  const start = Date.now()
  try {
    const res = await request('https://' + host + path, {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(12000),
      headers: { 'user-agent': agent, 'cache-control': 'no-cache' },
    })
    const rawBody = await res.text()
    return observed(host, path, 'runner', {
      statusCode: res.status, headers: Object.fromEntries(res.headers), rawBody,
      timings: { total: Date.now() - start }, tls: { authorized: true }, // fetch verifies HTTPS.
    })
  } catch {
    return { location: 'runner', issue: 'network' }
  }
}

// Anonymous Globalping HTTPS GETs use only the public root. Custom queries need auth.
// https://api.globalping.io/v1/spec.yaml — probe timeouts need at least 10s of extra polling time.
async function measure(host, request, wait) {
  const headers = { 'user-agent': agent, 'accept-encoding': 'gzip', 'content-type': 'application/json' }
  const body = JSON.stringify({
    type: 'http', target: host, timeout: 12,
    locations: countries.map(country => ({ country, limit: 1 })),
    measurementOptions: { protocol: 'HTTPS', request: { method: 'GET' } },
  })
  const signal = AbortSignal.timeout(30000)
  const start = await request(api, { method: 'POST', headers, body, signal, redirect: 'error' })
  if (start.status !== 202) return { unavailable: start.status }
  const { id } = await start.json()
  if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) return { unavailable: 'invalid ID' }
  // Bound the number of polls even for a broken API that keeps returning 304.
  for (let n = 0; n < 25; n++) {
    await wait(1000)
    const response = await request(api + '/' + id, { headers, signal, redirect: 'error' })
    if (response.status === 304) continue
    if (response.status !== 200) return { unavailable: response.status }
    const tag = response.headers.get('etag')
    if (tag) headers['if-none-match'] = tag
    const data = await response.json()
    if (data.status === 'in-progress') continue
    if (data.target !== host || data.type !== 'http' || !Array.isArray(data.results)) {
      return { unavailable: 'invalid result' }
    }
    return { samples: countries.map(location => {
      const item = data.results.find(row => row.probe?.country === location)
      if (!item?.result) return { location, issue: 'missing probe' }
      return observed(host, '/', location, item.result)
    }) }
  }
  return { unavailable: 'timeout' }
}

export async function monitor({ request = fetch, wait = sleep, log = console.log } = {}) {
  let blocked
  let failed = false
  let coverageLost = false

  async function check(host, path, regional) {
    const url = 'https://' + host + path
    const attempts = []
    for (let round = 1; round <= 2; round++) {
      if (round === 2) await wait(15000)
      const report = regional
        ? blocked ? { unavailable: blocked } : await measure(host, request, wait).catch(() => ({ unavailable: 'API error' }))
        : { samples: [await direct(host, path, request)] }
      const samples = report.samples || []
      log(JSON.stringify({ at: new Date().toISOString(), url, round, regional, ...report }))
      attempts.push(samples)
      if (samples.length && samples.every(row => !row.issue)) return
      if (round === 1) log('::warning::First check incomplete or failed for ' + url)
      if ([401, 403, 429].includes(report.unavailable)) {
        blocked = report.unavailable
        break
      }
    }

    const [first, last = []] = attempts
    const responses = last.filter(s => s.status)
    if (regional && responses.length < 2) {
      log('::error::Insufficient independent HTTPS responses for ' + url + ' (coverage gap)')
      coverageLost = true
    }
    // A provider error or one unreachable remote probe is not a confirmed site failure.
    const repeated = last.filter(s => s.issue && s.issue !== 'missing probe' &&
      first.some(prev => prev.location === s.location && prev.issue && prev.issue !== 'missing probe'))
    const bad = repeated.filter(s => s.status || !regional || repeated.length >= 2)
    if (bad.length) {
      log('::error::Repeated failure at ' + bad.map(s => s.location).join(', ') + ' for ' + url)
      failed = true
    } else if (last.some(s => s.issue)) {
      log('::warning::Partial or inconsistent probe results for ' + url)
    }
  }

  // 16 probe tests per scheduled run, at most 32 with retries. Avoid bursts at the API.
  const local = [check(primary, '/', false), check(primary, '/?lang=zh', false),
    ...hosts.slice(1).map(host => check(host, '/experiences?lang=zh', false))]
  for (const host of hosts) await check(host, '/', true)
  await Promise.all(local)
  return failed ? 1 : coverageLost ? 2 : 0
}

if (import.meta.main) process.exitCode = await monitor()
