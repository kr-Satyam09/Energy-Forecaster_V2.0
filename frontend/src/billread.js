/*
 Find the three things the app needs in an electricity bill's text: the units used, the dates the
 bill covers, and the amount to pay. The text comes from a photo (read by OCR in the browser)
 or from a PDF's own text, so it is messy: columns run together, "0" comes out as "O", labels
 are misspelt by a letter or two, and many Indian bills mix English and Hindi.

 Three ways to find the units, strongest first:
   1. a label such as "Units consumed", "Net billed units", "कुल यूनिट", with a number after it;
   2. the meter readings: two readings whose difference (times the meter's MF) is also printed;
   3. both together: a labelled number that equals the reading difference is almost certainly right.
 Dates come from a stated bill period, else from the two reading dates, else a guess from the
 bill date (flagged, so the screen asks the person to check).

 Nothing here leaves the browser, and nothing is stored. Pure functions, tested in tests/billread.test.js.
*/

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTHS_HI = [['जनवरी'], ['फरवरी'], ['मार्च'], ['अप्रैल', 'अप्रेल'], ['मई'], ['जून'], ['जुलाई'], ['अगस्त'],
  ['सितंबर', 'सितम्बर'], ['अक्टूबर', 'अक्तूबर'], ['नवंबर', 'नवम्बर'], ['दिसंबर', 'दिसम्बर']]

/* ---------- small helpers ---------- */
function edits(a, b) {                       // Levenshtein distance, for OCR-misspelt words
  if (a === b) return 0
  const m = a.length, n = b.length
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}
const slack = w => (w.length <= 4 ? 0 : w.length <= 6 ? 1 : 2)     // 'pres' must not match 'prev'

function monthOf(word) {                     // 'SEP', 'Sept', 'september', OCR 'SEF' -> 9; Hindi names too
  const w = word.toLowerCase()
  if (/^[a-z]+$/.test(w)) {
    const k = MONTHS.indexOf(w.slice(0, 3))
    if (k >= 0 && (w.length === 3 || w === 'sept' || new Date(2000, k, 1).toLocaleString('en', { month: 'long' }).toLowerCase().startsWith(w))) return k + 1
    if (w.length === 3) {                      // one wrong letter, if only one month is that close
      const near = MONTHS.map((m, i) => [edits(m, w), i]).filter(([d]) => d === 1)
      if (near.length === 1) return near[0][1] + 1
    }
    return 0
  }
  const h = word.normalize('NFD').replace(/\u093C/g, '')
  const k = MONTHS_HI.findIndex(names => names.some(x => x.normalize('NFD').replace(/\u093C/g, '') === h))
  return k + 1
}

const pad = n => String(n).padStart(2, '0')
const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`
function validDay(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}
const year4 = y => (y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y)
export const dayNum = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5
export const addDaysIso = (iso, n) => new Date((dayNum(iso) + n) * 864e5).toISOString().slice(0, 10)

/* ---------- cleaning ---------- */
export function clean(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/[०-९]/g, c => String(c.charCodeAt(0) - 0x966))                      // Devanagari digits
    .replace(/(?<=\d)[Oo](?=[\d.,]|\b)/g, '0').replace(/(?<![A-Za-z])[Oo](?=\d)/g, '0')  // 2O5 -> 205
    .replace(/(?<=\d)[lI|](?=\d)/g, '1')                                         // 1l76 -> 1176
    .replace(/\b(?:rs|inr)\s*\.?\s*(?=\d)/gi, '₹ ')                                // Rs.2,288 -> ₹ 2,288
    .replace(/[“”"]/g, ' ')
}
/* lower-case words of a line, Latin and Devanagari, nukta dropped */
const words = line => (line.toLowerCase().normalize('NFD').replace(/\u093C/g, '').normalize('NFC').match(/[a-z]+|[\u0900-\u097F]+/g) || [])

/* Does the line contain this label? Latin words may be off by a letter or two (OCR), Hindi must match.
   Returns the character index just after the label, or -1. */
export function findLabel(line, label) { return findLabelSpan(line, label)[1] }
export function findLabelSpan(line, label) {
  const lw = label.split(' ')
  const re = /[a-z]+|[\u0900-\u097F]+/gi
  const toks = []
  let m
  const low = line.normalize('NFD').replace(/\u093C/g, '').normalize('NFC')
  while ((m = re.exec(low))) toks.push({ w: m[0].toLowerCase(), end: m.index + m[0].length, start: m.index })
  for (let i = 0; i + lw.length <= toks.length; i++) {
    let ok = true
    for (let j = 0; j < lw.length && ok; j++) {
      const a = toks[i + j].w, b = lw[j]
      ok = /[a-z]/.test(b) ? (a === b || (a.length > 3 && edits(a, b) <= slack(b))) : a === b
    }
    if (ok) return [mapIndex(line, low, toks[i].start), mapIndex(line, low, toks[i + lw.length - 1].end)]
  }
  return [-1, -1]
}
function mapIndex(orig, low, i) {             // NFD normalisation can shift indexes in Hindi text; map back roughly
  return orig.length === low.length ? i : Math.round(i * orig.length / Math.max(1, low.length))
}

/* ---------- dates ---------- */
const MON_RE = '([A-Za-z]{3,9}|[\\u0900-\\u097F]{2,8})'
const DATE_RES = [
  // 2025-09-03
  { re: /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, f: m => [+m[1], +m[2], +m[3]] },
  // 03-SEP-2025, 03.SEP2025, 3 Sep 2025, 03-Sept-25, 05-Mar-2020, 3 सितंबर 2025
  { re: new RegExp(`\\b(\\d{1,2})\\s?[-/. ]?\\s?${MON_RE}[-/., ]{0,2}\\s?'?(\\d{4}|\\d{2})(?!\\d)`, 'g'), f: m => [year4(+m[3]), monthOf(m[2]), +m[1]] },
  // Sep 3, 2025
  { re: new RegExp(`\\b${MON_RE}\\s(\\d{1,2}),?\\s(\\d{4})\\b`, 'g'), f: m => [+m[3], monthOf(m[1]), +m[2]] },
  // 03-09-2025, 03/09/25, 11-08-10, 03.09.2025 (Indian order: day first)
  { re: /\b(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(\d{4}|\d{2})(?![\d/.-]?\d)/g, f: m => (+m[2] > 12 && +m[1] <= 12 ? [year4(+m[3]), +m[1], +m[2]] : [year4(+m[3]), +m[2], +m[1]]) },
]
const MONTH_RES = [
  // FEB-2020, Feb 2020, AUG-2019
  { re: new RegExp(`\\b${MON_RE}[-/.' ]{1,2}(\\d{4}|\\d{2})(?!\\d)`, 'g'), f: m => [year4(+m[2]), monthOf(m[1])] },
  // 08/2010
  { re: /\b(\d{1,2})\/(\d{4})\b/g, f: m => [+m[2], +m[1]] },
]
/* every date in a line: { iso, at, end } for full dates and { month: 'YYYY-MM' } for month-only ones */
export function datesIn(line) {
  const out = []
  const taken = []
  const free = (a, b) => !taken.some(([x, y]) => a < y && b > x)
  for (const { re, f } of DATE_RES) {
    for (const m of line.matchAll(re)) {
      const [y, mo, d] = f(m)
      const a = m.index, b = m.index + m[0].length
      if (!free(a, b) || !mo || !validDay(y, mo, d) || y < 2000 || y > 2100) continue
      taken.push([a, b]); out.push({ iso: isoOf(y, mo, d), at: a, end: b })
    }
  }
  for (const { re, f } of MONTH_RES) {
    for (const m of line.matchAll(re)) {
      const [y, mo] = f(m)
      const a = m.index, b = m.index + m[0].length
      if (!free(a, b) || !mo || mo > 12 || y < 2000 || y > 2100) continue
      taken.push([a, b]); out.push({ month: `${y}-${pad(mo)}`, at: a, end: b })
    }
  }
  return out.sort((p, q) => p.at - q.at)
}

/* ---------- numbers ---------- */
/* numbers in a line, with dates, times and long ids (phone, account numbers) left out */
export function maskDates(line) {
  let s = line
  for (const d of datesIn(line)) s = s.slice(0, d.at) + ' '.repeat(d.end - d.at) + s.slice(d.end)
  return s.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, m => ' '.repeat(m.length))     // times too
}
export function numbersIn(line) {
  const s = maskDates(line)
  const out = []
  for (const m of s.matchAll(/(?<![\w.,])(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(?!,\d|\.\d|\d)/g)) {
    const digits = m[1].replace(/,/g, '')
    if (digits.length > 9) continue                                           // phone or account numbers
    out.push({ v: Number(digits + (m[2] || '')), at: m.index, end: m.index + m[0].length, dec: !!m[2] })
  }
  return out
}

/* ---------- what to look for ---------- */
const UNIT_LABELS = [
  ['net billed units', 11], ['net billed unit', 11], ['units consumed', 10], ['unit consumed', 10], ['consumed units', 10],
  ['billed units', 10], ['billed unit', 10], ['units billed', 10], ['kwh consumed', 10], ['energy consumed', 9],
  ['total units', 9], ['total unit', 9], ['total consumption', 9], ['net consumption', 9], ['consumption kwh', 9],
  ['billing units', 8], ['consumption', 6], ['units', 5], ['unit', 4],
  ['यूनिट खपत', 10], ['उपभुक्त यूनिट', 10], ['कुल यूनिट', 9], ['बिल्ड यूनिट', 9], ['कुल खपत', 9], ['खपत', 6], ['उपभोग', 6], ['यूनिट', 5], ['इकाई', 5],
]
const UNIT_SKIP = ['average', 'avg', 'previous', 'last', 'months', 'month', 'history', 'year', 'sanctioned', 'load', 'contract', 'kva',
  'rate', 'per', 'slab', 'upto', 'charge', 'charges', 'paise', 'subsidy', 'free', 'औसत', 'पिछले', 'माह', 'दर', 'भार']
const AMOUNT_LABELS = [
  ['total amount payable', 10], ['net amount payable', 10], ['amount payable', 9], ['payable amount', 9], ['net payable', 9],
  ['payable by due date', 9], ['total amount due', 9], ['amount due', 8], ['total payable', 8], ['bill amount', 6], ['net amount', 6],
  ['total amount', 6], ['current bill', 5], ['total bill', 5],
  ['कुल देय राशि', 10], ['देय राशि', 9], ['देय धनराशि', 9], ['कुल देय', 9], ['भुगतान योग्य', 8], ['कुल राशि', 6],
]
const AMOUNT_SKIP = ['after', 'late', 'surcharge', 'arrear', 'arrears', 'rebate', 'subsidy', 'deposit', 'acd', 'adjustment', 'adj', 'paid', 'previous',
  'interest', 'security', 'बाद', 'अधिभार', 'बकाया', 'छूट', 'जमा']
const PRES = ['present reading', 'current reading', 'curr reading', 'closing reading', 'new reading', 'pres', 'present', 'वर्तमान रीडिंग', 'वर्तमान पठन', 'चालू रीडिंग']
const PREV = ['previous reading', 'prev reading', 'past reading', 'opening reading', 'old reading', 'last reading', 'prev', 'previous', 'पिछली रीडिंग', 'पूर्व रीडिंग', 'पिछला पठन', 'पिछली']
const MF = ['multiplying factor', 'multiplication factor', 'mf', 'm f']
const PERIOD = ['billing period', 'bill period', 'period', 'billing cycle', 'bill cycle', 'consumption period', 'from', 'अवधि', 'बिल अवधि']
const PREV_DATE = ['previous reading date', 'prev reading date', 'last reading date', 'prev rdg dt', 'previous rdg date', 'old reading date', 'पिछली रीडिंग तिथि', 'पिछली रीडिंग दिनांक']
const PRES_DATE = ['present reading date', 'current reading date', 'reading date', 'curr rdg dt', 'pres rdg dt', 'वर्तमान रीडिंग तिथि', 'वर्तमान रीडिंग दिनांक', 'रीडिंग दिनांक', 'रीडिंग तिथि']
const BILL_DATE = ['bill date', 'bill dt', 'date of bill', 'bill issue date', 'issue date', 'billing date', 'बिल दिनांक', 'बिल तिथि', 'बिल जारी']

const hasAny = (ws, list) => list.some(x => ws.includes(x))
const HEADING = /^\W*(units?|यूनिट|इकाई)\s*(no\.?\s*)?[-–:.]?\s*(\d{1,2}|[ivx]{1,4})\b(?!\s*(kwh|units?)\b)/i

/* Is this an electricity bill at all? Count the kinds of things every bill has. Class notes or a
   receipt can mention "units" or "energy", but not most of these together. */
const BILL_SIGNS = [
  /electric|बिजली|विद्युत/i, /\bbill\b|बिल/i, /\bkwh\b/i, /\bmeter\b|मीटर/i,
  /consumer|account\s*(no|number)|\ba\/c\b|\bca\s*no|उपभोक्ता|खाता/i, /\bdue\b|payable|देय/i,
  /tariff|sanctioned|connected load|स्वीकृत भार|श्रेणी/i, /reading|रीडिंग|पठन/i,
  /units?\s+consumed|billed\s+units?|consumption|खपत|उपभोग/i,
]
const ANCHOR = [1, 4]                         // a bill names itself or its customer
export function billSigns(text) {
  const hit = BILL_SIGNS.map(re => re.test(text))
  return { count: hit.filter(Boolean).length, anchored: ANCHOR.some(i => hit[i]) }
}
/* the word right before a label (if it touches it) and everything between the label and its number */
function context(line, start, numAt) {
  const before = /([A-Za-z]+|[\u0900-\u097F]+)[\s:/-]?$/.exec(line.slice(Math.max(0, start - 16), start))
  return (before ? words(before[1]) : []).concat(words(line.slice(start, numAt)))
}
function labelHits(lines, labels, skip) {
  const hits = []
  lines.forEach((line, i) => {
    const ws = words(line)
    if (skip && hasAny(ws, skip)) return
    let best = null
    for (const [lab, w] of labels) {
      const [start, at] = findLabelSpan(line, lab)
      if (at >= 0 && (!best || w > best.w)) best = { lab, w, at, start }
    }
    if (best) hits.push({ i, ...best })
  })
  return hits
}
/* the first number after a label: same line, else the next line or two */
function numberAfter(lines, i, at, ok) {
  const here = numbersIn(lines[i]).filter(n => n.at >= at && ok(n))
  if (here.length) return { ...here[0], line: i }
  for (let k = i + 1; k <= Math.min(lines.length - 1, i + 2); k++) {
    if (labelHits([lines[k]], UNIT_LABELS.concat(AMOUNT_LABELS)).length) break    // next label: stop
    const nx = numbersIn(lines[k]).filter(ok)
    if (nx.length) return { ...nx[0], line: k }
  }
  return null
}
function dateAfter(lines, i, at) {
  const here = datesIn(lines[i]).filter(d => d.iso && d.at >= at)
  if (here.length) return here[0].iso
  const nx = i + 1 < lines.length ? datesIn(lines[i + 1]).filter(d => d.iso) : []
  return nx.length ? nx[0].iso : null
}

/* Meter readings: a later reading minus an earlier one equals a number printed nearby
   (the units), possibly times the meter's MF. Returns the most recent such triple. */
function readingTriples(lines, mf) {
  const found = []
  const factors = [...new Set([1, mf].filter(x => x && x >= 1 && x <= 10000))]
  for (let i = 0; i < lines.length; i++) {
    const here = numbersIn(lines[i]).filter(n => !n.dec || Number.isInteger(n.v))
    const near = here.concat(i + 1 < lines.length ? numbersIn(lines[i + 1]) : [])
    for (const a of here) for (const b of here) {
      if (b.v <= a.v || a.v < 10 || b.v > 99999999) continue
      const d = b.v - a.v
      const after = Math.max(a.end, b.end)
      for (const f of factors) {
        const u = Math.round(d * f * 100) / 100
        if (u < 1 || u > 1000000) continue
        // the units are printed after both readings (same line) or on the line below
        if (near.some(n => n !== a && n !== b && Math.abs(n.v - u) < 0.01 && (here.includes(n) ? n.at >= after : true))) found.push({ prev: a.v, pres: b.v, mf: f, units: u, line: i })
      }
    }
  }
  return found.sort((p, q) => q.pres - p.pres)[0] || null
}

/* ---------- the reader ---------- */
export function readBill(raw, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const lines = clean(raw).split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const latest = addDaysIso(today, 60)
  const out = { units: null, start: null, end: null, period: null, amount: null, billDate: null }

  // MF, readings
  const mfHit = labelHits(lines, MF.map(x => [x, 1]))[0]
  const mfNum = mfHit && numberAfter(lines, mfHit.i, mfHit.at, n => n.v >= 1 && n.v <= 10000)
  const mf = mfNum ? mfNum.v : 1
  const triple = readingTriples(lines, mf)
  let labelled = { pres: null, prev: null }
  for (const [k, list] of [['pres', PRES], ['prev', PREV]]) {
    const h = labelHits(lines, list.map(x => [x, x.length]), ['date', 'dt', 'तिथि', 'दिनांक', 'month'])[0]
    const n = h && numberAfter(lines, h.i, h.at, x => x.v >= 0 && x.v < 1e8)
    if (n) labelled[k] = n.v
  }

  // units: labelled candidates, checked against the readings
  const gap = labelled.pres != null && labelled.prev != null && labelled.pres > labelled.prev ? labelled.pres - labelled.prev : null
  const diffs = gap == null ? [] : [...new Set([1, mf])].map(f => Math.round(gap * f * 100) / 100)
  const agreesWith = v => (triple && Math.abs(triple.units - v) < 0.01) || diffs.some(d => Math.abs(d - v) < 0.01)
  const slabby = i => /\d\s*(-|to)\s*\d/.test(maskDates(lines[i]))          // "0-100 units" tables are rates, not use
  const cands = labelHits(lines, UNIT_LABELS).map(h => {
    if (slabby(h.i)) return null
    const weak = h.w <= 5                     // a bare "Unit" / "यूनिट": easily something else
    if (weak && HEADING.test(lines[h.i])) return null                              // "Unit 1", "UNIT - II: Thermodynamics"
    const n = numberAfter(lines, h.i, h.at, x => x.v > 0 && x.v <= 1000000)
    if (!n) return null
    const c = { value: n.v, label: h.lab, w: h.w, line: n.line, near: n.line === h.i, kwh: /^\s*kwh/i.test(lines[n.line].slice(n.end)) }
    if (weak && c.value < 10 && !c.kwh) return null                                // "Unit 3", "unit 1 of the syllabus"
    // a bare label must sit right next to its number: "UNITS: 310", "Units (kWh) 176", not "Units and dimensions, page 12"
    if (weak && n.line === h.i && !/^[\s:.\-–=|]*(\(?\s*kwh\s*\)?)?[\s:.\-–=|]*$/i.test(lines[h.i].slice(h.at, n.at))) return null
    if (weak && n.line !== h.i && !(triple && triple.line === n.line)) return null
    if (n.line === h.i) {                     // "Units consumed: 176": skip "Average units", "units @ rate" and the like
      if (hasAny(context(lines[h.i], h.start, n.at), UNIT_SKIP)) return null
    } else if (triple && triple.line === n.line) {
      c.value = triple.units                   // a table: the label heads a column, the row below holds the readings
    } else {
      if (hasAny(words(lines[h.i]), UNIT_SKIP)) return null
      c.w -= 2                                 // a number on another line is a weaker match
    }
    return c
  }).filter(Boolean)
  lines.forEach((l, i) => {                    // "245 kWh" with no label
    if (slabby(i) || hasAny(words(l), UNIT_SKIP)) return
    for (const n of numbersIn(l)) {             // not a definition such as "1 kWh = 3.6 MJ"
      if (/^\s*kwh\b(?!\s*=)/i.test(l.slice(n.end)) && !/=\s*$/.test(l.slice(0, n.at)) && n.v > 0) cands.push({ value: n.v, label: 'kWh', w: 5, line: i, near: true, kwh: true })
    }
  })
  for (const c of cands) { c.agrees = agreesWith(c.value); c.score = c.w + (c.agrees ? 6 : 0) + (c.kwh ? 1 : 0) }
  cands.sort((a, b) => b.score - a.score || a.line - b.line)
  if (cands.length) {
    const c = cands[0]
    out.units = { value: c.value, how: c.agrees ? 'both' : 'label', label: c.label, sure: c.agrees || (c.near && c.w >= 9) }
  } else if (triple) {
    out.units = { value: triple.units, how: 'readings', label: null, sure: false, readings: triple }
  } else if (diffs.length) {
    out.units = { value: diffs[0], how: 'readings', label: null, sure: false }
  }

  // bill date (used to check and to guess the period)
  const bd = labelHits(lines, BILL_DATE.map(x => [x, x.length]))
  for (const h of bd) { const d = dateAfter(lines, h.i, h.at); if (d && d <= latest) { out.billDate = d; break } }

  // the period: stated, else reading dates, else dates on the readings' line, else a guess
  const okSpan = (a, b) => a && b && a < b && dayNum(b) - dayNum(a) >= 6 && dayNum(b) - dayNum(a) <= 92 && b <= latest
  for (const h of labelHits(lines, PERIOD.map(x => [x, x.length]))) {
    const ds = [lines[h.i], lines[h.i + 1] || ''].flatMap(l => datesIn(l)).filter(d => d.iso).map(d => d.iso)
    const pair = ds.length >= 2 ? [ds[0], ds[1]].sort() : null
    if (pair && okSpan(...pair)) { out.start = pair[0]; out.end = pair[1]; out.period = { how: 'stated', sure: true }; break }
  }
  if (!out.start) {
    const p = labelHits(lines, PREV_DATE.map(x => [x, x.length]))[0], q = labelHits(lines, PRES_DATE.map(x => [x, x.length]))
      .find(h => !p || h.i !== p.i || h.at !== p.at)
    const a = p && dateAfter(lines, p.i, p.at), b = q && dateAfter(lines, q.i, q.at)
    if (okSpan(a, b)) { out.start = a; out.end = addDaysIso(b, -1); out.period = { how: 'readings', sure: true } }
  }
  if (!out.start) {
    const rows = triple ? [triple.line, triple.line - 1, triple.line + 1] : []
    for (const r of rows.filter(r => r >= 0 && r < lines.length)) {
      const ds = datesIn(lines[r]).filter(d => d.iso).map(d => d.iso).sort()
      if (ds.length >= 2 && okSpan(ds[ds.length - 2], ds[ds.length - 1])) {
        out.start = ds[ds.length - 2]; out.end = addDaysIso(ds[ds.length - 1], -1); out.period = { how: 'readings', sure: true }; break
      }
    }
  }
  if (!out.start) {                            // two dates about a month apart, ending on or before the bill date
    const cap = out.billDate || today         // meters are read a few days before the bill is made
    const all = [...new Set(lines.flatMap(l => datesIn(l)).filter(d => d.iso && d.iso < cap).map(d => d.iso))].sort()
    let best = null
    for (let x = 0; x < all.length; x++) for (let y = x + 1; y < all.length; y++) {
      const g = dayNum(all[y]) - dayNum(all[x])
      if (g >= 25 && g <= 62 && (!out.billDate || dayNum(cap) - dayNum(all[y]) <= 20) && (!best || all[y] > best[1])) best = [all[x], all[y]]
    }
    if (best) { out.start = best[0]; out.end = addDaysIso(best[1], -1); out.period = { how: 'guess', sure: false } }
    else if (out.billDate) { out.end = addDaysIso(out.billDate, -1); out.start = addDaysIso(out.billDate, -30); out.period = { how: 'bill date', sure: false } }
  }

  // amount to pay
  const amts = labelHits(lines, AMOUNT_LABELS).map(h => {
    const n = numberAfter(lines, h.i, h.at, x => x.v >= 1 && x.v <= 10000000 && !(out.units && x.v === out.units.value && !x.dec))
    if (!n || hasAny(n.line === h.i ? context(lines[h.i], h.start, n.at) : words(lines[h.i]), AMOUNT_SKIP)) return null
    return { value: n.v, label: h.lab, score: h.w, line: n.line }
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.line - b.line)
  if (amts.length) out.amount = { value: amts[0].value, label: amts[0].label }

  // not a bill (class notes, a receipt, a random page): say so rather than offer numbers
  const signs = billSigns(lines.join('\n'))
  out.isBill = (signs.count >= 3 && signs.anchored) || !!(out.units && out.units.sure)
  return out
}
