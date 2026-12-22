// Render the actual guest components. Only the client bundle and public markup ship.
import { mkdtempDisposableSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { contentPaths, localized } from '../search.mjs'

const temp = mkdtempDisposableSync(resolve('.render-'))
try {
  await build({
    configFile: false, envDir: false, plugins: [react()],
    build: {
      ssr: 'src/main.jsx',
      outDir: temp.path,
      copyPublicDir: false,
      rolldownOptions: { output: { entryFileNames: 'entry.mjs' } },
    },
  })
  const { GuestApp } = await import(pathToFileURL(resolve(temp.path, 'entry.mjs')))
  const year = new Date().getUTCFullYear()
  const views = {}
  for (const path of [...contentPaths, '/404']) {
    for (const lang of ['en', 'zh']) {
      const app = createElement(GuestApp, { initial: { path, hash: '' }, lang, year })
      // The document head already preloads the current route's single cover.
      const view = renderToString(app).replace(/^(?:<link rel="preload"[^>]*>)+/, '')
      if (!view.includes('<h1') || view.includes('<form') || view.includes('<script')) {
        throw Error('Unexpected guest markup at ' + path)
      }
      views[localized(path, lang)] = view
    }
  }
  await writeFile('dist/.prerender.json', JSON.stringify({ year, views }))
  console.log('Rendered ' + Object.keys(views).length + ' guest views including 404s')
} finally {
  temp.remove()
}
