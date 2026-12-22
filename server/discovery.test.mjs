import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { faq } from '../faq.mjs'
import { sources } from '../guide.mjs'
import { contentPaths, localized } from '../search.mjs'
import { createApp } from './start.mjs'

const origin = 'https://cloudstay.co.nz'
const shell = readFileSync(new URL('../index.html', import.meta.url))
const urls = contentPaths.flatMap((path) => [path, localized(path, 'zh')])
const views = Object.fromEntries(urls.map((url) => [url, '<main>' + url + '</main>']))

async function app(t, mode, base = origin, content = views) {
  const temp = mkdtempDisposableSync(join(import.meta.dirname, '.test-'))
  writeFileSync(join(temp.path, 'index.html'), shell)
  writeFileSync(join(temp.path, '.prerender.json'), JSON.stringify({ year: 2026, views: content }))
  writeFileSync(join(temp.path, 'sample.webp'), 'demo')
  const server = createApp(temp.path, (_, res) => res.end('{}'), {
    PUBLIC_ORIGIN: base, CLOUDSTAY_SEARCH: mode,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    temp.remove()
  })
  return (path, options) =>
    fetch('http://127.0.0.1:' + server.address().port + path, { redirect: 'manual', ...options })
}

test('preview serves localized HTML and clean reciprocal URLs without listing pages for indexing', async (t) => {
  const get = await app(t)
  const titles = new Set()
  const descriptions = new Set()
  for (const path of contentPaths) {
    for (const lang of ['en', 'zh']) {
      const url = localized(path, lang)
      const response = await get(path + '?lang=' + lang + '&utm_source=untrusted&reference=test123', {
        headers: { 'X-Forwarded-Host': 'untrusted.invalid' },
      })
      const html = await response.text()
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('x-robots-tag'), 'noindex')
      assert.equal(response.headers.get('content-language'), lang === 'zh' ? 'zh-CN' : 'en-NZ')
      assert.equal(html.match(/name="robots" content="noindex"/g)?.length, 1)
      assert.equal(html.match(/rel="canonical"/g)?.length, 1)
      assert.ok(html.includes('rel="canonical" href="' + origin + url + '"'))
      assert.ok(html.includes('hreflang="en" href="' + origin + path + '"'))
      assert.ok(html.includes('hreflang="zh-Hans" href="' + origin + path + '?lang=zh"'))
      assert.ok(html.includes('hreflang="x-default" href="' + origin + path + '"'))
      assert.ok(html.includes('<main>' + url + '</main>'))
      assert.doesNotMatch(html, /untrusted|test123|utm_source|VacationRental|AggregateRating|"offers"/)
      const graph = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1])
      const page = graph['@graph'][1]
      assert.equal(page.url, origin + url)
      assert.equal(page.inLanguage, response.headers.get('content-language'))
      if (path === '/faq') {
        assert.deepEqual(page.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), faq.map((i) => i[lang]))
      }
      if (path === '/experiences') assert.deepEqual(page.citation, sources.map((s) => s.url))
      titles.add(page.name)
      descriptions.add(page.description)
    }
  }
  assert.equal(titles.size, urls.length)
  assert.equal(descriptions.size, urls.length)
  assert.doesNotMatch(await (await get('/robots.txt')).text(), /Sitemap:|Disallow: \/$/m)
  for (const path of ['/llms.txt', '/sitemap.xml', '/.prerender.json', '/%2eprerender.json']) {
    assert.equal((await get(path)).status, 404)
  }
})

test('guide mode exposes only the two complete guide URLs, with consistent HTML, HEAD and sitemap', async (t) => {
  const get = await app(t, 'guide')
  const sample = await get('/sample.webp')
  assert.equal(sample.status, 200)
  assert.equal(sample.headers.get('x-robots-tag'), 'noindex')
  const guides = ['/experiences', '/experiences?lang=zh']
  for (const url of urls) {
    const res = await get(url)
    const html = await res.text()
    const allowed = guides.includes(url)
    assert.equal(res.headers.get('x-robots-tag'), allowed ? null : 'noindex')
    assert.equal(/name="robots" content="index,follow,max-image-preview:large"/.test(html), allowed)
    const head = await get(url, { method: 'HEAD' })
    assert.equal(head.headers.get('content-length'), String(Buffer.byteLength(html)))
    assert.equal(head.headers.get('x-robots-tag'), res.headers.get('x-robots-tag'))
    assert.equal(await head.text(), '')
  }
  const map = await get('/sitemap.xml')
  assert.match(map.headers.get('content-type'), /^application\/xml/)
  const xml = await map.text()
  assert.deepEqual([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]), guides.map((u) => origin + u))
  for (const lang of ['en', 'zh-Hans', 'x-default']) {
    assert.equal(xml.split('hreflang="' + lang + '"').length, 3)
  }
  const llms = await (await get('/llms.txt')).text()
  for (const url of guides) assert.ok(llms.includes('(' + origin + url + ')'))
  assert.doesNotMatch(xml + llms, /residences|admin|\/stay|\/api|NZD|\/faq|\/contact/)
  const robots = await (await get('/robots.txt')).text()
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'))
  assert.ok(robots.includes('Disallow: /api/'))
})

test('malformed origins, unrelated hosts, partial builds and unknown modes stay out of discovery', async (t) => {
  for (const [base, mode, content] of [
    ['', 'guide'], ['https://foo:secret@example.com', 'guide'], ['http://cloudstay.co.nz', 'guide'],
    ['https://www.cloudstay.nz', 'guide'], ['not a URL', 'guide'], [origin, 'live'],
    [origin, 'guide', { '/experiences': '<p>English only</p>' }],
  ]) {
    const get = await app(t, mode, base, content)
    const page = await get('/experiences')
    assert.equal(page.headers.get('x-robots-tag'), 'noindex')
    const html = await page.text()
    assert.doesNotMatch(html, /secret|not a URL/)
    assert.match(html, /name="robots" content="noindex"/)
    assert.equal((await get('/sitemap.xml')).status, 404)
  }
})

test('private routes and errors never advertise guest data, even with discovery enabled', async (t) => {
  const get = await app(t, 'guide')
  for (const path of ['/admin', '/stay', '/contact', '/api/admin', '/unknown', '/404']) {
    const r = await get(path + '?lang=zh&email=personal&reference=CS-test')
    assert.equal(r.status, ['/unknown', '/404'].includes(path) ? 404 : 200)
    assert.equal(r.headers.get('x-robots-tag'), 'noindex')
    assert.doesNotMatch(await r.text(), /personal|CS-test|rel="canonical"|hreflang|application\/ld\+json|og:url/)
  }
  for (const [path, expected] of [['/index.html', '/'], ['/experiences/', '/experiences']]) {
    const r = await get(path + '?lang=zh&email=personal')
    assert.equal(r.status, 308)
    assert.equal(r.headers.get('location'), expected + '?lang=zh')
  }
})
