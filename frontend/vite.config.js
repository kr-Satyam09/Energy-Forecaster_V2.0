import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, /api is forwarded to the FastAPI server, so the site and API share one origin
// (no CORS needed). `npm run build` writes the site into backend/static, which FastAPI serves.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8000' } },
  build: { outDir: '../backend/static', emptyOutDir: true, sourcemap: false },
})
