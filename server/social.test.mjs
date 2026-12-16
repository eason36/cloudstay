import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { sharePage } from './social.mjs'
import { houses } from '../houses.mjs'

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
test('shared links localize the page and expose only residence and language', () => {
  for (const h of houses) {
    for (const lang of ['zh', 'en']) {
      const path = '/residences/' + h.id
      const html = sharePage(
        page,
        path,
        'lang=' + lang + '&email=private&note=secret',
        'https://example.com',
      )
      assert.ok(html.includes('<title>' + h[lang] + ' · Cloudstay</title>'))
      assert.ok(
        html.includes('property="og:image" content="https://example.com/images/' + h.id + '.webp"'),
      )
      assert.ok(
        html.includes('property="og:url" content="https://example.com' + path + '?lang=' + lang + '"'),
      )
      assert.ok(html.includes('rel="preload" href="/images/' + h.id + '.webp"'))
      assert.doesNotMatch(html, /private&|secret|email=/)
    }
  }
})
test('no guessed public address if origin is not configured', () => {
  const html = sharePage(page, '/', 'lang=zh', '')
  assert.match(html, /<html lang="zh-CN">/)
  assert.match(html, /特卡波湖畔隐居/)
  assert.doesNotMatch(html, /og:image|og:url/)
})

test('editorial pages preload their own cover, while admin avoids a guest image preload', () => {
  for (const [path, id] of [
    ['/story', 'journal-table'],
    ['/experiences', 'journal-shore'],
    ['/stay', 'armchair'],
  ]) {
    const html = sharePage(page, path, 'lang=zh', 'https://example.org')
    assert.ok(html.includes('rel="preload" href="/images/' + id + '.webp"'))
    assert.ok(html.includes('property="og:image" content="https://example.org/images/' + id + '.webp"'))
  }
  assert.doesNotMatch(sharePage(page, '/admin'), /rel="preload"/)
})

test('unknown link paths never become share metadata', () => {
  const html = sharePage(page, '/private-location', 'lang=zh', 'https://example.org')
  assert.doesNotMatch(html, /private-location/)
})
