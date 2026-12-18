// Display preferences kept in this browser only (larger text, calmer motion).
const KEY = 'ef-prefs'
export function getPrefs() {
  try { return { large: false, calm: false, theme: 'system', unit: 'm2', ...JSON.parse(localStorage.getItem(KEY) || '{}') } }
  catch { return { large: false, calm: false, theme: 'system', unit: 'm2' } }
}
export function setPrefs(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* storage may be blocked */ }
  applyPrefs(p)
}
const sysDark = window.matchMedia('(prefers-color-scheme: dark)')
export const resolvedTheme = (p = getPrefs()) => (p.theme === 'system' ? (sysDark.matches ? 'dark' : 'light') : p.theme)
export function applyPrefs(p = getPrefs()) {
  const root = document.documentElement
  root.dataset.size = p.large ? 'large' : 'normal'
  root.dataset.motion = p.calm ? 'calm' : 'full'
  root.dataset.theme = resolvedTheme(p)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', root.dataset.theme === 'dark' ? '#0B1220' : '#FFFFFF')
  window.dispatchEvent(new Event('ef-theme'))
}
sysDark.addEventListener('change', () => { if (getPrefs().theme === 'system') applyPrefs() })
export const isLight = () => document.documentElement.dataset.theme === 'light'
export function motionOK() {
  return document.documentElement.dataset.motion !== 'calm' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
