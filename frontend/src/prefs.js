// Display preferences kept in this browser only (larger text, calmer motion).
const KEY = 'ef-prefs'
export function getPrefs() {
  try { return { large: false, calm: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') } }
  catch { return { large: false, calm: false } }
}
export function setPrefs(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* storage may be blocked */ }
  applyPrefs(p)
}
export function applyPrefs(p = getPrefs()) {
  document.documentElement.dataset.size = p.large ? 'large' : 'normal'
  document.documentElement.dataset.motion = p.calm ? 'calm' : 'full'
}
export function motionOK() {
  return document.documentElement.dataset.motion !== 'calm' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
