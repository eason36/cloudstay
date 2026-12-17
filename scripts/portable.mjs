// Standalone walkthrough, or a static GitHub Pages preview. Both use simulated data.
// node scripts/portable.mjs /path/to/Cloudstay-demo.html
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const root = fileURLToPath(new URL('../', import.meta.url))
const pages = process.argv[2] === '--pages'
const file = pages
  ? resolve(root, 'dist-pages/index.html')
  : resolve(process.argv[2] || 'Cloudstay-demo.html')
const scripts = resolve(root, 'scripts')
const asset = async (name, type) => {
  const bytes = await readFile(resolve(root, 'public', name))
  if (pages) {
    await writeFile(resolve(dirname(file), name), bytes)
    return './' + name
  }
  return 'data:' + type + ';base64,' + bytes.toString('base64')
}

// Adapt the normal JSX entry without changing the production build or its routes.
// The imports shadow network, navigation and storage APIs only in this artifact.
const adapt = {
  name: 'portable',
  enforce: 'pre',
  transform(source, id) {
    if (!id.startsWith(resolve(root, 'src') + '/') || !/\.jsx?$/.test(id)) return
    if (id.endsWith('/main.jsx')) {
      // The portable app has one script, including the host dashboard.
      source = source.replace(
        /const Office\s*=\s*lazy\(\(\)\s*=>\s*import\(['"]\.\/office['"]\)\)/,
        "import Office from './office'",
      )
      const mount =
        /createRoot\(document\.getElementById\(['"]root['"]\)\)\.render\(([\s\S]*)\)\s*;?\s*$/
      if (!mount.test(source)) throw Error('Expected a React mount point at the end of src/main.jsx.')
      source = source.replace(
        mount,
        (_, app) =>
          "const root = createRoot(document.getElementById('root')); startPortable(()=>root.render(" +
          app +
          '))',
      )
    }
    if (id.endsWith('/ui.jsx')) {
      source = source.replace(
        /export function media\(path\)\s*{[^}]*}/,
        'export function media(path) {return embedded[path]}',
      )
    }
    if (!pages && id.endsWith('/residence.jsx')) {
      // A private local filename or a synthetic offline URL should never be shared.
      source = source.replace(
        /<Share name=\{name\}\s*\/>/,
        "<span>{t('Offline preview', '离线预览')}</span>",
      )
    }
    if (id.endsWith('/office.jsx')) {
      // This build uses a dedicated in-memory model, with no credentials.
      // Never render a password form to the person opening the local file.
      const login = /function Login\([^)]*\)\s*\{[\s\S]*?\n\}/
      if (!login.test(source)) throw Error('Offline host entry needs updating.')
      source = source
        .replace(
          login,
          'function Login({submit}){useEffect(()=>{submit()},[]);return <p>正在载入演示数据…</p>}',
        )
        .replace('onClick={logout}', 'onClick={returnGuest}')
        .replace('退出登录', '结束体验')
    }
    source = source.replace(/src=\{(\s*['"]\/images\/[^}]+)\}/g, 'src={embedded[$1]}')
    source = source.replace(/src=(['"])(\/(?:images\/[^'"]+|mark\.svg))\1/g, "src={embedded['$2']}")
    const runtime = JSON.stringify(resolve(scripts, 'portable-client.mjs'))
    return (
      'import { startPortable, returnGuest, embedded, virtualURL as location, navigation as history, memory as localStorage, request as fetch } from ' +
      runtime +
      '\n' +
      source
    )
  },
}

const result = await build({
  root,
  configFile: false,
  mode: pages ? 'pages' : 'portable',
  envDir: false,
  plugins: [adapt, react()],
  build: {
    write: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: () => true,
    rolldownOptions: {
      input: resolve(root, 'src/main.jsx'),
      output: { format: 'iife', codeSplitting: false },
    },
  },
})
const chunks = result.output.filter((x) => x.type === 'chunk')
const styles = result.output.filter((x) => x.fileName.endsWith('.css'))
if (chunks.length !== 1 || styles.length !== 1 || result.output.length !== 2) {
  throw Error('Offline build must contain exactly one JS chunk and one stylesheet.')
}

if (pages) {
  await mkdir(resolve(dirname(file), 'images'), { recursive: true })
  await mkdir(resolve(dirname(file), 'films'), { recursive: true })
  await writeFile(resolve(dirname(file), '.nojekyll'), '')
}
const images = { '/mark.svg': await asset('mark.svg', 'image/svg+xml') }
for (const id of ['lake', 'ridge', 'pine']) {
  const path = 'films/' + id + '.mp4'
  images['/' + path] = await asset(path, 'video/mp4')
}
for (const name of (await readdir(resolve(root, 'public/images'))).sort()) {
  if (!name.endsWith('.webp')) continue
  images['/images/' + name] = await asset('images/' + name, 'image/webp')
}
const style = styles[0].source.replace(/url\(["']?(\/images\/[^)'"]+)['"]?\)/g, (_, url) => {
  if (!images[url]) throw Error('Missing offline image ' + url)
  return 'url(' + images[url] + ')'
})
const navigationStyle = await readFile(resolve(scripts, 'portable.css'), 'utf8')
const html = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; media-src ${pages ? "'self'" : 'data:'}; img-src ${pages ? "'self' " : ''}data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Cloudstay · ${pages ? 'Lake Tekapo Hideaways' : '离线体验'}</title>
<meta name="description" content="新西兰特卡波湖畔度假屋 · Cloudstay, Lake Tekapo, New Zealand. 预订演示，仅供体验。">
${pages ? '<link rel="preload" href="./images/lake.webp" as="image">' : ''}
<link rel="icon" href="${images['/mark.svg']}">
<style>${style}\n${navigationStyle}</style></head>
<body>
<div id="demo-bar">
  <span id="demo-info"></span>
  <button id="demo-switch"></button>
</div>
<div id="root"></div>
<noscript>请使用支持 JavaScript 的浏览器打开此文件。</noscript>
<script type="application/json" id="demo-images">${JSON.stringify(images).replaceAll('<', '\\u003c')}</script>
<script>${chunks[0].code.replace(/<\/script/gi, '<\\/script')}</script>
</body></html>`
await mkdir(dirname(file), { recursive: true })
await writeFile(file, html)
console.log('Wrote ' + file + ' (' + (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB)')
