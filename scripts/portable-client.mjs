// Everything imported from this file belongs to the static preview and offline walkthrough only.
// There is deliberately no network fallback, no persisted data and no real login.
export { request } from './portable-data.mjs'

export const embedded = JSON.parse(document.getElementById('demo-images').textContent)
const preferences = new Map()
export const memory = {
  getItem: (key) => preferences.get(key) ?? null,
  setItem: (key, value) => preferences.set(key, value),
}

// A fragment keeps every reload under the repository's Pages subdirectory.
const pages = import.meta.env.MODE === 'pages'
const readPath = () => {
  if (location.hash.startsWith('#/')) return location.hash.slice(1)
  const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh'
  return '/?lang=' + lang
}
const base = 'https://offline.invalid'
export const virtualURL = new URL(readPath(), base)
const isAdmin = () => virtualURL.pathname === '/admin'
let guestPath = isAdmin() ? '/?lang=zh' : readPath()
let mount
const switcher = document.getElementById('demo-switch')
const label = document.getElementById('demo-info')

function banner() {
  const zh = isAdmin() || document.documentElement.lang.startsWith('zh')
  label.textContent = pages
    ? zh
      ? '演示网站 · 刷新后数据清空'
      : 'Demo only · Resets on refresh'
    : zh
      ? '离线体验 · 刷新后数据清空'
      : 'Offline demo · Resets on refresh'
  switcher.textContent = isAdmin() ? '返回旅客端 ↗' : zh ? '体验房东后台 ↗' : 'Host view ↗'
}
function route(path, operation) {
  virtualURL.href = new URL(path, virtualURL).href
  const relative = virtualURL.pathname + virtualURL.search + virtualURL.hash
  if (!isAdmin()) guestPath = relative
  if (operation) {
    try {
      history[operation](null, '', (pages ? './#' : '#') + relative)
    } catch {
      /* Some embedded browsers disallow file history. Memory navigation still works. */
    }
  }
}
export const navigation = {
  pushState: (_, title, path) => route(path, 'pushState'),
  replaceState: (_, title, path) => route(path, 'replaceState'),
}

function switchPage(path, fromBrowser = false) {
  const wasAdmin = isAdmin()
  route(path, fromBrowser ? null : 'pushState')
  if (wasAdmin !== isAdmin()) {
    window.scrollTo({ top: 0, behavior: 'instant' })
    mount()
    banner()
  }
  if (!fromBrowser) window.dispatchEvent(new Event('popstate'))
}

export function returnGuest() {
  switchPage(guestPath)
}

export function startPortable(render) {
  mount = render
  banner()
  new MutationObserver(banner).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  })
  switcher.onclick = () => switchPage(isAdmin() ? guestPath : '/admin')

  // Sync local navigation before the app sees native Back / Forward events.
  window.addEventListener(
    'popstate',
    (event) => {
      if (event.isTrusted) switchPage(readPath(), true)
    },
    { capture: true },
  )
  document.addEventListener('click', (event) => {
    const a = event.target.closest('a')
    if (!a || event.defaultPrevented) return
    const href = a.getAttribute('href')
    if (!href || href.startsWith('blob:') || href.startsWith('data:')) return
    event.preventDefault()
    if (href.startsWith('/') || href.startsWith('#')) switchPage(href)
  })
  render()
}
