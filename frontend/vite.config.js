import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import ocrAssets from './ocr-assets.js'

// In development, /api is forwarded to the FastAPI server, so the site and API share one origin
// (no CORS needed). `npm run build` writes the site into backend/static, which FastAPI serves.
// ocrAssets serves the in-browser bill reader's engine and language files from this site (see ocr-assets.js).
export default defineConfig({
  plugins: [react(), ocrAssets()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8000' } },
  build: { outDir: '../backend/static', emptyOutDir: true, sourcemap: false },
})
