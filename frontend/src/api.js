// All calls go to our own origin. State-changing requests carry the CSRF token
// from the `csrf` cookie in a header, which other websites cannot read or forge.
function readCookie(name) {
  const hit = document.cookie.split('; ').find(c => c.startsWith(name + '='))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : ''
}
const csrfToken = () => readCookie('__Host-csrf') || readCookie('csrf')

let csrfReady = null
export function ensureCsrf(force = false) {
  if (force || !csrfReady || !csrfToken()) csrfReady = fetch('/api/auth/csrf', { credentials: 'same-origin' })
  return csrfReady
}

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

function messageFrom(body, status) {
  const d = body && body.detail
  if (Array.isArray(d)) return d.map(x => String(x).replace(/^body\./, '').replace(/^[a-z_.]+: (Value error, )?/i, '')).join(' ')
  if (typeof d === 'string') return d
  if (status === 429) return 'Too many attempts. Wait a minute and try again.'
  return 'Something went wrong. Please try again.'
}

// The free server sleeps after 15 idle minutes. While it wakes, the host answers with its own
// HTML page (or a 502/503/504) instead of our JSON, so the request never reached our code and is
// safe to send again. We tell the app (the "Waking up" notice) and retry for up to 90 seconds.
// A request that is merely slow (over 4 seconds) also shows the notice until it finishes.
export const timing = { limit: 90_000, slow: 4_000, first: 2_000, max: 8_000 } // changed only by tests
let waiting = 0
function waking(on) {
  waiting = Math.max(0, waiting + (on ? 1 : -1))
  window.dispatchEvent(new CustomEvent('ef-waking', { detail: waiting > 0 }))
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const notOurs = res => !(res.headers.get('content-type') || '').includes('application/json') && (res.status >= 502 || res.ok)

export async function api(path, opts = {}) {
  const started = Date.now()
  let shown = false
  const timer = setTimeout(() => { shown = true; waking(true) }, timing.slow)
  try {
    for (let wait = timing.first; ; wait = Math.min(wait * 1.5, timing.max)) {
      try {
        return await once(path, opts)
      } catch (e) {
        const asleep = e instanceof Asleep || e instanceof TypeError // TypeError: network error while the host restarts
        if (!asleep || Date.now() - started > timing.limit) {
          if (asleep) throw new ApiError(503, 'The server is not answering. Check your internet and try again in a minute.')
          throw e
        }
        if (!shown) { shown = true; waking(true) }
        await sleep(wait)
      }
    }
  } finally {
    clearTimeout(timer)
    if (shown) waking(false)
  }
}

class Asleep extends Error {}

async function once(path, { method = 'GET', body, retry = true } = {}) {
  const unsafe = method !== 'GET'
  if (unsafe) await ensureCsrf()
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(unsafe ? { 'X-CSRF-Token': csrfToken() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (notOurs(res) && res.status !== 204) throw new Asleep()
  let data = null
  try { data = await res.json() } catch { /* empty body */ }
  if (res.status === 403 && unsafe && retry && /Security token/.test(data?.detail || '')) {
    await ensureCsrf(true)
    return once(path, { method, body, retry: false })
  }
  if (!res.ok) throw new ApiError(res.status, messageFrom(data, res.status))
  return data
}

// units: one decimal for small amounts (a home's day: 4.4 kWh), whole numbers above 20
export const units = n => fmt(n, Math.abs(Number(n)) < 20 ? 1 : 0)
export const fmt = (n, d = 0) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d })
