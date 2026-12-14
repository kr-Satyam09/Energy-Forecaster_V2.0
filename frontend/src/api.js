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

export async function api(path, { method = 'GET', body, retry = true } = {}) {
  const unsafe = method !== 'GET'
  if (unsafe) await ensureCsrf()
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(unsafe ? { 'X-CSRF-Token': csrfToken() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try { data = await res.json() } catch { /* empty body */ }
  if (res.status === 403 && unsafe && retry && /Security token/.test(data?.detail || '')) {
    await ensureCsrf(true)
    return api(path, { method, body, retry: false })
  }
  if (!res.ok) throw new ApiError(res.status, messageFrom(data, res.status))
  return data
}

export const fmt = (n, d = 0) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d })
