/*
 "Listen": read a result's summary out loud with the device's own voices (the Web Speech API).
 Nothing is sent to our server. For English we show Chrome's three Google voices (US, UK female,
 UK male) when the browser has them, else all its English voices; for Hindi, Hindi voices. Some are online voices
 from the device's maker (Google, Microsoft, Apple), which receive the summary's text; the voice
 list marks them, and the person can pick any other voice.

 The text is spoken a paragraph at a time (long ones split at sentence ends). That lets the
 screen show which part is being read, lets "Pause" resume from the same place, and avoids
 Chrome cutting off long speech, without the stop-start feel of one sentence at a time.
*/

export const RATES = { normal: 1, fast: 1.2 }

/* Words voices say the American way, respelled so they sound the way people say them in India
   (spoken only; the screen keeps the real spelling). Hindi text already spells them in Devanagari. */
const SAY_EN = [
  [/\bgeysers\b/gi, 'geezers'], [/\bgeyser\b/gi, 'geezer'],
  [/\bACs\b/g, 'A Cs'], [/\bAC\b/g, 'A C'], [/\bBEE\b/g, 'B E E'], [/\bLED\b/g, 'L E D'],
  [/\bkW\b/g, 'kilowatt'],
]
const SAY_HI = [[/\bAC\b/g, 'ए सी'], [/\bBEE\b/g, 'बी ई ई'], [/\bLED\b/g, 'एल ई डी'], [/\bkW\b/g, 'किलोवाट']]

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

/* Symbols a voice would read badly, in words. */
export function speakable(text, lang = 'en') {
  const hi = lang === 'hi'
  let s = String(text)
    .replace(/\s*\(kWh\)/g, '')
    .replace(/₹\s?([\d,]+(?:\.\d+)?)/g, hi ? '$1 रुपये' : '$1 rupees')
    .replace(/\bkWh\s*\/\s*yr\b/g, hi ? 'यूनिट प्रति वर्ष' : 'units a year')
    .replace(/\bMWh\b/g, hi ? 'मेगावाट घंटे' : 'megawatt hours')
    .replace(/\bkWh\b/g, hi ? 'यूनिट' : 'units')
    .replace(/\s?°C/g, hi ? ' डिग्री' : ' degrees')
    .replace(/\s?m²/g, hi ? ' वर्ग मीटर' : ' square metres')
    .replace(/(\d)\s?%/g, hi ? '$1 प्रतिशत' : '$1 percent')
    .replace(/(\d)\s?–\s?(\d)/g, hi ? '$1 से $2' : '$1 to $2')         // en dash ranges only; dates keep their hyphens
  for (const [re, say] of hi ? SAY_HI : SAY_EN) s = s.replace(re, say)
  return s.replace(/\s{2,}/g, ' ').trim()
}

/* Sentences, so each can be spoken (and shown) on its own. Hindi ends sentences with "।". */
export function sentences(text) {
  return String(text).split(/(?<=[.!?।])\s+(?=\S)/).map(x => x.trim()).filter(Boolean)
}

/* Paragraph-sized pieces: whole paragraphs, long ones cut at sentence ends (about 220 characters). */
export function chunks(text, max = 220) {
  const out = []
  let cur = ''
  for (const s of sentences(text)) {
    if (cur && (cur + ' ' + s).length > max) { out.push(cur); cur = s } else cur = cur ? cur + ' ' + s : s
  }
  if (cur) out.push(cur)
  return out
}

const norm = v => (v.lang || '').toLowerCase().replace('_', '-')
const NATURAL = /natural|neural|enhanced|premium|wavenet/i
/* English: only Chrome's three Google voices when the browser has them (the first is the default).
   Other browsers and phones don't have them, so there we list all their English voices. */
const EN_VOICES = ['Google US English', 'Google UK English Female', 'Google UK English Male']
/* The voices for a language, best first. */
export function voicesFor(voices, lang = 'en') {
  const want = lang === 'hi' ? 'hi' : 'en'
  const all = (voices || []).filter(v => norm(v).startsWith(want))
  if (want === 'en') {
    const google = EN_VOICES.map(n => all.find(v => v.name === n)).filter(Boolean)
    if (google.length) return google
  }
  const score = v => (want === 'hi' && norm(v) === 'hi-in' ? 4 : 0) + (NATURAL.test(v.name) ? 3 : 0) + (/google/i.test(v.name) ? 1 : 0) + (v.default ? 0.5 : 0)
  return all.sort((a, b) => score(b) - score(a))
}
/* The chosen voice (by its id) if the device still has it, else the best one; null if the language has none. */
export function pickVoice(voices, lang = 'en', chosen = null) {
  const list = voicesFor(voices, lang)
  return list.find(v => chosen && (v.voiceURI === chosen || v.name === chosen)) || list[0] || null
}
/* A short name for the voice list: "Neerja (India, natural, online)". */
export function voiceLabel(v) {
  const name = v.name.replace(/^(Microsoft|Google|Apple)\s+/i, '').replace(/\s*[-–]\s*.*$/, '').replace(/\s*\((natural|neural|enhanced|premium)\)/i, '').replace(/\s+online\b/i, '').trim()
  const region = norm(v).endsWith('-in') ? 'India' : norm(v).split('-')[1]?.toUpperCase()
  const bits = [!new RegExp(`\\b${region}\\b`, 'i').test(name) && region, NATURAL.test(v.name) && 'natural', !v.localService && 'online'].filter(Boolean)
  return bits.length ? `${name} (${bits.join(', ')})` : name
}

/* Voices load late in some browsers (Chrome): wait for them briefly. */
export function loadVoices(wait = 1500) {
  const ss = window.speechSynthesis
  const now = ss.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise(resolve => {
    const done = () => { ss.removeEventListener?.('voiceschanged', done); clearTimeout(timer); resolve(ss.getVoices()) }
    const timer = setTimeout(done, wait)
    ss.addEventListener?.('voiceschanged', done)
  })
}

/*
 Speak a list of { text, part } one after another. onPart(part | null) says which part is being
 read (null when finished or stopped). Returns { stop(), at() }: at() is the index to resume from.
*/
let generation = 0
export function speakAll(items, { lang = 'en', rate = 1, voice = null, from = 0, onPart = () => {} } = {}) {
  const ss = window.speechSynthesis
  const me = ++generation
  let i = from
  const next = () => {
    if (me !== generation) return
    if (i >= items.length) { onPart(null); return }
    const u = new window.SpeechSynthesisUtterance(items[i].text)
    u.lang = voice?.lang || (lang === 'hi' ? 'hi-IN' : 'en-US')
    if (voice) u.voice = voice
    u.rate = rate
    u.onstart = () => { if (me === generation) onPart(items[i].part) }
    u.onend = () => { if (me === generation) { i++; next() } }
    u.onerror = e => { if (me === generation && e?.error !== 'interrupted' && e?.error !== 'canceled') { i++; next() } }
    ss.speak(u)
  }
  ss.cancel()
  setTimeout(next, 60)                 // Chrome may drop an utterance queued right after cancel()
  return {
    stop() { if (me === generation) { generation++; ss.cancel(); onPart(null) } },
    at: () => i,
  }
}
