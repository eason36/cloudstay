import { alternates, contentPaths, discoverable, escapeHtml, localized } from '../search.mjs'

// Only advertise content that is actually allowed to appear in search.
export function discoveryFiles(origin, mode) {
  const paths = contentPaths.filter((path) => discoverable(path, origin, mode))
  const files = new Map()
  const robots = ['User-agent: *', 'Allow: /', 'Disallow: /api/']
  if (paths.length) {
    robots.push('', 'Sitemap: ' + origin + '/sitemap.xml')
    const rows = []
    const overview = ['# Cloudstay', '', '> Lake Tekapo, New Zealand. Accommodation listings are demonstrations only.', '', '## Travel guides', '']
    for (const path of paths) {
      const links = Object.entries(alternates(path, origin))
        .map(([lang, url]) => '    <xhtml:link rel="alternate" hreflang="' + lang + '" href="' + escapeHtml(url) + '"/>')
        .join('\n')
      for (const lang of ['en', 'zh']) {
        const url = origin + localized(path, lang)
        rows.push('  <url>\n    <loc>' + escapeHtml(url) + '</loc>\n' + links + '\n  </url>')
        const title = lang === 'zh' ? '特卡波湖一日游与观星指南' : 'A day in Lake Tekapo, walks and stargazing'
        overview.push('- [' + title + '](' + url + ')')
      }
    }
    const sitemap = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      ...rows, '</urlset>', '',
    ].join('\n')
    files.set('/sitemap.xml', sitemap)
    files.set('/llms.txt', overview.join('\n') + '\n')
  }
  files.set('/robots.txt', robots.join('\n') + '\n')
  return files
}
