/*
 Turn a bill (a photo, or a PDF) into text, right here in the browser, then find the numbers.
 Loaded only when someone picks a file, so the rest of the app stays small.

 - PDF with real text (most e-bills): read the text directly with pdf.js. Instant and exact.
 - Photo, or a scanned PDF: straighten the light (grey, stretched contrast), make small pictures
   bigger, and read it with Tesseract (OCR). English first; if the units or dates are missing
   or unsure, read again with Hindi as well, since many state-board bills label them only in Hindi.

 The file is never uploaded, stored or logged. The engine and language files come from this
 site (see ocr-assets.js); the browser caches them after the first use.
*/
import { readBill } from '../billread.js'

const BASE = typeof __OCR_BASE__ !== 'undefined' ? __OCR_BASE__ : '/ocr'   // set by ocr-assets.js
const MAX_SIDE = 2400        // bigger photos are scaled down: no gain, much slower
const MIN_SIDE = 1700        // small pictures are scaled up: OCR needs letters ~20 px tall

export class LockedPdf extends Error { constructor(wrong) { super(wrong ? 'wrong password' : 'locked'); this.wrong = wrong } }
export class Cancelled extends Error { constructor() { super('cancelled') } }

const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '')
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/* ---------- pictures ---------- */
async function pictureCanvas(file) {
  let bmp
  try { bmp = await createImageBitmap(file) }          // follows the photo's EXIF rotation
  catch { throw new Error('picture') }
  const long = Math.max(bmp.width, bmp.height)
  const k = long > MAX_SIDE ? MAX_SIDE / long : long < MIN_SIDE ? Math.min(3, MIN_SIDE / long) : 1
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'
  x.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  evenLight(x, c.width, c.height)
  return c
}
/* grey, with the darkest 2% made black and the lightest 2% white: helps dim or yellowed photos */
function evenLight(x, w, h) {
  const img = x.getImageData(0, 0, w, h), p = img.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8; p[i] = g; hist[g]++ }
  const n = w * h
  let lo = 0, hi = 255, acc = 0
  while (lo < 255 && (acc += hist[lo]) < n * 0.02) lo++
  acc = 0
  while (hi > 0 && (acc += hist[hi]) < n * 0.02) hi--
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, ((p[i] - lo) * 255) / span)); p[i] = p[i + 1] = p[i + 2] = g }
  x.putImageData(img, 0, 0)
}
/* a small copy to show next to the numbers, so the person can compare */
function thumb(c) {
  const k = Math.min(1, 420 / c.width)
  const t = document.createElement('canvas')
  t.width = Math.round(c.width * k); t.height = Math.round(c.height * k)
  t.getContext('2d').drawImage(c, 0, 0, t.width, t.height)
  return t.toDataURL('image/jpeg', 0.72)
}

/* ---------- PDFs ---------- */
async function openPdf(file, password) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const data = new Uint8Array(await file.arrayBuffer())
  try {
    return await pdfjs.getDocument({ data, password, disableFontFace: true, enableXfa: false, isOffscreenCanvasSupported: true }).promise
  } catch (e) {
    if (e?.name === 'PasswordException') throw new LockedPdf(!!password)
    throw new Error('pdf')
  }
}
/* the PDF's own text, rebuilt into lines (items that share a baseline join up, left to right) */
async function pdfText(doc) {
  const out = []
  for (let n = 1; n <= Math.min(3, doc.numPages); n++) {
    const page = await doc.getPage(n)
    const items = (await page.getTextContent()).items.filter(i => i.str && i.str.trim())
    const rows = []
    for (const it of items) {
      const y = it.transform[5], x = it.transform[4]
      let row = rows.find(r => Math.abs(r.y - y) < Math.max(2, (it.height || 8) * 0.4))
      if (!row) rows.push(row = { y, parts: [] })
      row.parts.push({ x, s: it.str })
    }
    rows.sort((a, b) => b.y - a.y)
    for (const r of rows) out.push(r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join('  '))
  }
  return out.join('\n')
}
async function pdfCanvases(doc) {
  const out = []
  for (let n = 1; n <= Math.min(2, doc.numPages); n++) {
    const page = await doc.getPage(n)
    const v1 = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: Math.min(4, 2000 / v1.width) })
    const c = document.createElement('canvas')
    c.width = Math.round(vp.width); c.height = Math.round(vp.height)
    await page.render({ canvas: c, viewport: vp, background: '#ffffff' }).promise
    evenLight(c.getContext('2d', { willReadFrequently: true }), c.width, c.height)
    out.push(c)
  }
  return out
}

/* ---------- OCR ---------- */
async function ocr(canvases, langs, onStage, signal) {
  const { createWorker } = await import('tesseract.js')
  let worker
  const stop = () => worker?.terminate()
  signal?.addEventListener('abort', stop)
  try {
    worker = await createWorker(langs, 1, {
      workerPath: `${BASE}/worker.min.js`, corePath: `${BASE}/core`, langPath: `${BASE}/lang`,
      workerBlobURL: false, cacheMethod: 'none', gzip: true,
      logger: m => onStage(m.status === 'recognizing text' ? 'reading' : 'loading', m.progress || 0),
    }, { debug_file: '/dev/null' })             // no engine chatter in the console, even while loading Hindi
    if (signal?.aborted) throw new Cancelled()
    // "one column of text of varying sizes": keeps each row of a bill's tables on one line
    // (the automatic layout often drops bordered table rows, which hold the meter readings)
    await worker.setParameters({ tessedit_pageseg_mode: '4', debug_file: '/dev/null' })   // and no engine chatter in the console
    let text = ''
    for (let i = 0; i < canvases.length; i++) {
      const { data } = await worker.recognize(canvases[i])
      text += data.text + '\n'
    }
    return text
  } catch (e) {
    if (signal?.aborted) throw new Cancelled()
    throw e
  } finally {
    signal?.removeEventListener('abort', stop)
    worker?.terminate()
  }
}

/* how much a reading found: units count most, then dates, then the amount */
const found = r => (r.units ? 3 + (r.units.sure ? 1 : 0) : 0) + (r.start ? 2 + (r.period?.sure ? 1 : 0) : 0) + (r.amount ? 1 : 0)

/**
 * Read a bill file. onStage(stage, progress) with stage 'opening' | 'loading' | 'reading' | 'hindi'.
 * Returns { bill, preview, source: 'pdf' | 'scan' | 'photo', text }.
 */
export async function readBillFile(file, { onStage = () => {}, signal, password, today = localToday() } = {}) {
  const check = () => { if (signal?.aborted) throw new Cancelled() }
  onStage('opening', 0)
  let canvases, source, preview
  if (isPdf(file)) {
    const doc = await openPdf(file, password)
    check()
    const text = await pdfText(doc)
    const bill = readBill(text, { today })
    // a PDF with real text is exact: use it if it is a bill with units, or if it is plainly not a bill
    if (text.replace(/\s/g, '').length >= 60 && (bill.units || !bill.isBill)) { doc.destroy?.(); return { bill, preview: null, source: 'pdf', text } }
    canvases = await pdfCanvases(doc)               // a scan inside a PDF: read the picture
    doc.destroy?.()
    source = 'scan'
  } else {
    canvases = [await pictureCanvas(file)]
    source = 'photo'
  }
  check()
  preview = thumb(canvases[0])
  let text = await ocr(canvases, 'eng', onStage, signal)
  let bill = readBill(text, { today })
  if (!bill.units || !bill.period?.sure) {        // missing or unsure: read again, with Hindi labels too
    check()
    onStage('hindi', 0)
    const text2 = await ocr(canvases, 'eng+hin', (s, p) => onStage(s === 'reading' ? 'hindi' : s, p), signal)
    const bill2 = readBill(text2, { today })
    if (found(bill2) > found(bill)) { bill = bill2; text = text2 }
  }
  return { bill, preview, source, text }
}
