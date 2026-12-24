import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import App from './App.jsx'
import { AuthProvider } from './auth.jsx'
import { applyPrefs } from './prefs.js'
import { applyLang } from './i18n.js'
import Waking from './components/Waking.jsx'

applyPrefs()
applyLang()

// A soft light follows the pointer across cards and tiles (CSS reads --mx/--my). One listener for the page.
window.addEventListener('pointermove', e => {
  const el = e.target.closest?.('.card, .task, .tile3')
  if (!el) return
  const r = el.getBoundingClientRect()
  el.style.setProperty('--mx', `${e.clientX - r.left}px`)
  el.style.setProperty('--my', `${e.clientY - r.top}px`)
}, { passive: true })

// Charts and cards animate when they come into view, not while they are still off-screen:
// their animations wait (paused) until the element is a fifth visible, then play once.
const io = 'IntersectionObserver' in window && new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target) }
}), { threshold: 0.2 })
const watch = root => root.querySelectorAll?.('.card, .chart, .task, .kpi, .hrow').forEach(el => { if (!el.classList.contains('seen')) io.observe(el) })
if (io) {
  document.documentElement.classList.add('io-on')     // without it nothing waits, so nothing can stay hidden
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches?.('.card, .chart, .task, .kpi, .hrow')) io.observe(n); watch(n) } })))
    .observe(document.body, { childList: true, subtree: true })
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider><App /></AuthProvider>
      <Waking />
    </BrowserRouter>
  </React.StrictMode>
)
