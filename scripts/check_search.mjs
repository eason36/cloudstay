// Offline crawl of the production build. Never contact the real site or open its database.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { realpath } from 'node:fs/promises'
import { createApp } from '../server/start.mjs'
import { contentPaths, localized } from '../search.mjs'

const origin = 'https://cloudstay.co.nz'
const root = await realpath('dist')
const pages = contentPaths.flatMap((path) => [path, localized(path, 'zh')])
const guides = ['/experiences', '/experiences?lang=zh']
await realpath('dist/.prerender.json')

for (const mode of ['preview', 'guide']) {
  const server = createApp(root, (_, res) => res.writeHead(405).end(), {
    PUBLIC_ORIGIN: origin, CLOUDSTAY_SEARCH: mode,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const get = (path, options = {}) => fetch('http://127.0.0.1:' + server.address().port + path, {
    redirect: 'manual', signal: AbortSignal.timeout(5000), ...options,
  })
  try {
    const indexed = []
    const documents = new Map()
    const images = new Set()
    for (const url of pages) {
      const response = await get(url)
      const html = await response.text()
      assert.equal(response.status, 200, url)
      const body = html.split('<body>')[1]
      assert.equal(body.match(/<h1[ >]/g)?.length, 1, url)
      assert.ok(html.includes('rel="canonical" href="' + origin + url + '"'), url)
      for (const name of ['Googlebot', 'OAI-SearchBot']) {
        const crawled = await get(url, { headers: { 'User-Agent': name } })
        assert.equal(await crawled.text() === html, true, 'HTML varies for ' + name + ' at ' + url)
      }
      const blocked = html.includes('name="robots" content="noindex"')
      assert.equal(response.headers.get('x-robots-tag') === 'noindex', blocked, url)
      if (!blocked) indexed.push(url)
      assert.doesNotMatch(body, /<form|NZD [0-9]|CS-[A-Z0-9]{8}/)
      documents.set(url, body)
      for (const m of body.matchAll(/<img [^>]*src="([^"]+)"/g)) images.add(m[1])
    }
    const expected = mode === 'guide' ? guides : []
    assert.deepEqual(indexed, expected)
    let count = 0
    for (const [url, html] of documents) {
      for (const [, href] of html.matchAll(/<a [^>]*href="([^"]+)"/g)) {
        const target = new URL(href, origin + url)
        if (target.origin !== origin) continue
        const dest = target.pathname + target.search
        if (!['/contact', '/stay'].includes(dest.split('?')[0])) {
          assert.ok(documents.has(dest), url + ' links to unknown page ' + dest)
          if (target.hash) assert.ok(documents.get(dest).includes('id="' + target.hash.slice(1) + '"'), href)
        }
        count++
      }
    }
    for (const path of images) {
      assert.ok(path.startsWith('/'))
      const image = await get(path, { method: 'HEAD' })
      assert.equal(image.status, 200, path)
      assert.match(image.headers.get('content-type'), /^image\//)
      assert.equal(image.headers.get('x-robots-tag'), 'noindex')
    }
    const sitemap = await get('/sitemap.xml')
    const llms = await get('/llms.txt')
    assert.equal(sitemap.status, expected.length ? 200 : 404)
    assert.equal(llms.status, sitemap.status)
    const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    const overview = [...(await llms.text()).matchAll(/\]\((https:[^)]+)\)/g)].map((m) => m[1])
    assert.deepEqual(urls, expected.map((u) => origin + u))
    assert.deepEqual(overview, urls)
    console.log(mode, documents.size, 'documents,', count, 'internal links,', images.size,
      'images,', indexed.length, 'indexable. HTML identical across three user agents.')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}
