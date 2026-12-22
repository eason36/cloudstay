import { escapeHtml, pageHead, publicOrigin } from '../search.mjs'

// Absolute URLs only use the configured origin. Never reflect the request's Host or query.
export function sharePage(html, path, query, base = process.env.PUBLIC_ORIGIN, mode = '', rendered) {
  const origin = publicOrigin(base)
  const lang = new URLSearchParams(query).get('lang')
  const head = pageHead(path, lang, origin, mode)
  const view = rendered?.views[head.key] || ''
  const root = '<div id="root" data-page="' + escapeHtml(head.key) + '" data-origin="' +
    escapeHtml(origin) + '" data-search="' + (mode === 'guide' ? 'guide' : 'preview') +
    '" data-year="' + (rendered?.year || '') + '">'
  return html
    .replace('<html lang="en-NZ">', '<html lang="' + head.locale + '">')
    .replace(/<title>[^<]*<\/title>/, () => '<title>' + escapeHtml(head.title) + '</title>')
    .replace(/<meta\s+name="(?:description|robots)"[^>]*>/g, '')
    .replace(/<link rel="preload" href="\/images\/lake\.webp" as="image"[^>]*>/, '')
    .replace('</head>', () => head.tags + '\n</head>')
    .replace('<div id="root"></div>', () => root + view + '</div>')
}
