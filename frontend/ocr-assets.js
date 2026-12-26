/*
 The bill reader runs Tesseract (OCR) inside the browser. Its engine, worker and English/Hindi
 language files come from npm packages and are served from this site, never from a CDN:
 nothing about a bill, not even which files the page loads, goes to anyone else.

 `npm run dev` serves them straight from node_modules; `npm run build` copies them into
 backend/static/ocr/<version>/ (about 13 MB in all, but a phone downloads only one engine,
 about 4 MB, plus 3 MB of English, and only the first time someone reads a bill).
*/
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const NM = path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules')
const VERSION = JSON.parse(fs.readFileSync(path.join(NM, 'tesseract.js', 'package.json'), 'utf8')).version
export const OCR_BASE = `/ocr/${VERSION}`

// served path (under OCR_BASE) -> file in node_modules
const FILES = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  // the engine in three builds; the worker picks the fastest one the device supports
  'core/tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'core/tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'core/tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  // trained language data (tessdata "best_int"), Apache-2.0
  'lang/eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'lang/hin.traineddata.gz': '@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz',
}
const LICENSES = ['tesseract.js/LICENSE.md', 'tesseract.js-core/LICENSE', 'pdfjs-dist/LICENSE']

function licenceText() {
  return LICENSES.map(f => {
    const p = path.join(NM, f)
    return fs.existsSync(p) ? `==== ${f.split('/')[0]} ====\n${fs.readFileSync(p, 'utf8')}` : ''
  }).join('\n\n') + '\n==== tessdata (eng, hin) ====\nApache License 2.0, https://github.com/tesseract-ocr/tessdata_best\n'
}

export default function ocrAssets() {
  return {
    name: 'ocr-assets',
    config: () => ({ define: { __OCR_BASE__: JSON.stringify(OCR_BASE) } }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (!url.startsWith(OCR_BASE + '/')) return next()
        const f = FILES[url.slice(OCR_BASE.length + 1)]
        if (!f) return next()
        res.setHeader('Content-Type', url.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
        fs.createReadStream(path.join(NM, f)).pipe(res)
      })
    },
    generateBundle() {
      for (const [to, from] of Object.entries(FILES)) {
        this.emitFile({ type: 'asset', fileName: `${OCR_BASE.slice(1)}/${to}`, source: fs.readFileSync(path.join(NM, from)) })
      }
      this.emitFile({ type: 'asset', fileName: `${OCR_BASE.slice(1)}/LICENSES.txt`, source: licenceText() })
    },
  }
}
