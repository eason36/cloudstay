// Workers module. Bind KV as STATE and add the cron trigger */5 * * * *.
// Only the scheduler probes sites or writes KV. Public GETs never trigger checks.
const key = 'cloudstay-v1'
const root = 'https://cloudstay.co.nz'
const path = '/experiences?lang=zh'
const pages = {en: '/', zh: '/?lang=zh', ops: '/_cloudstay/ops'}
const aliases = {www: 'www.cloudstay.co.nz', nz: 'cloudstay.nz', wwwnz: 'www.cloudstay.nz'}
const hourly = {guard: 'cloudstay.co.nz', guardnz: 'cloudstay.nz'}
const fields = ['backup', 'service', 'traffic']
const labels = [...Object.keys(pages), ...Object.keys(aliases), ...Object.keys(hourly),
  ...fields.flatMap(field => ['warning', 'critical', 'unknown'].map(level => field + '-' + level))]
const clean = values => labels.filter(label => values.includes(label))
const now = () => Math.floor(Date.now() / 1000)
const time = n => Number.isSafeInteger(n) && n > 0 && n <= now() + 60

// Reconstruct the public view from known fields, even if KV contains extra data.
async function read(env) {
  const s = await env.STATE.get(key, 'json')
  if (!s) return null
  if (s.v !== 1 || !time(s.at) || !time(s.wafAt) || s.wafAt > s.at ||
      !Array.isArray(s.events)) throw Error('state')
  const issues = clean(s.issues)
  const events = s.events.slice(-64).filter(e => time(e.at) && e.at <= s.at)
    .map(e => ({at: e.at, issues: clean(e.issues)}))
  return {v: 1, at: s.at, ok: !issues.length, issues, wafAt: s.wafAt, opsReady: s.opsReady === true, events}
}

async function probe(name, ops) {
  const target = pages[name] ? root + pages[name] : aliases[name]
    ? 'https://' + aliases[name] + path
    : 'https://' + hourly[name] + '/cloudstay-monitor-nonexistent.sqlite'
  let r
  try {
    r = await fetch(target, {
      redirect: 'manual', signal: AbortSignal.timeout(10000),
      headers: {'cache-control': 'no-cache', 'user-agent': 'CloudstayMonitor/2.0'},
      cf: {cacheTtl: 0}
    })
    const h = r.headers
    if (aliases[name]) return r.status === 301 && h.get('location') === root + path ? [] : [name]
    if (hourly[name]) return r.status === 403 && h.has('cf-ray') && !h.has('x-request-id') ? [] : [name]
    if (name === 'ops') {
      // Only during staged rollout, tolerate a missing endpoint until its first report.
      if (!ops.ready && r.status === 404) return []
      if (![200, 503].includes(r.status)) return [name]
      const body = await r.json()
      ops.ready = true
      const issues = fields.filter(k => body[k] !== 'ok').map(k =>
        k + '-' + (['critical', 'warning'].includes(body[k]) ? body[k] : 'unknown'))
      return issues.length ? issues : body.ok === true && r.status === 200 ? [] : [name]
    }
    const lang = name === 'zh' ? 'zh-CN' : 'en-NZ'
    if (r.status !== 200 || h.get('content-language') !== lang ||
        !/\bnoindex\b/i.test(h.get('x-robots-tag') || '')) return [name]
    const html = await r.text()
    return ['<html lang="' + lang + '"', 'id="demo-bar"', 'data-search="preview"',
      'name="robots" content="noindex"'].every(marker => html.includes(marker)) ? [] : [name]
  } catch {
    return [name]
  } finally {
    if (r?.body && !r.bodyUsed) await r.body.cancel().catch(() => {})
  }
}

async function scheduled(event, env) {
  const at = Math.floor(event.scheduledTime / 1000)
  const prev = await read(env)
  if (!time(at) || prev?.at >= at) return
  const guardDue = !prev || at - prev.wafAt >= 3600 || prev.issues.some(k => hourly[k])
  const names = [...Object.keys(pages), ...Object.keys(aliases)]
  if (guardDue) names.push(...Object.keys(hourly))
  const ops = {ready: !!prev?.opsReady}
  const results = new Map()
  async function check(ids) {
    for (let i = 0; i < ids.length; i += 6) {
      await Promise.all(ids.slice(i, i + 6).map(async id => results.set(id, await probe(id, ops))))
    }
  }
  await check(names)
  const retry = names.filter(id => results.get(id).length)
  if (retry.length) {
    await new Promise(resolve => setTimeout(resolve, 15000))
    await check(retry)
  }
  const issues = clean([...results.values()].flat())
  const events = prev?.events || []
  if (issues.join() !== (prev?.issues || []).join()) events.push({at, issues})
  await env.STATE.put(key, JSON.stringify({v: 1, at, ok: !issues.length, issues,
    opsReady: ops.ready, wafAt: guardDue ? at : prev.wafAt, events: events.slice(-64)}))
}

const headers = {'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff'}
export default {
  scheduled,
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/status') return new Response(null, {status: 404, headers})
    if (request.method !== 'GET') return new Response(null, {status: 405, headers: {...headers, allow: 'GET'}})
    try {
      const state = await read(env)
      if (state) return Response.json(state, {headers})
    } catch {}
    return Response.json({v: 1, ok: false}, {status: 503, headers})
  }
}
