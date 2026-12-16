import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { api } from './server/api.mjs'

function wireApi(server) {
  server.middlewares.use((req, res, next) => (req.url.startsWith('/api/') ? api(req, res) : next()))
}

export default defineConfig({
  plugins: [
    react(),
    { name: 'cloudstay-api', configureServer: wireApi, configurePreviewServer: wireApi },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/*.sqlite*'] },
  },
})
