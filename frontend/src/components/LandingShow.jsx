import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { BRAND } from '../brand.js'
import { useT } from '../i18n.js'
import { motionOK } from '../prefs.js'
import ParticleField from './ParticleField.jsx'
import { Icon } from './ui.jsx'

/*
 The landing page's "night" opening: always dark, whatever the theme, like a city at night.
 One idea carries it: electricity as light. The dotted landscape (our own 3D field) breathes and
 sends a current across now and then; a warm glow sits on the horizon. Below: four real numbers,
 then a grid of what the app does, each tile with a small moving picture of that feature. All motion stops in calm mode or with "reduce motion".
*/

/* true once the element is on screen (then stays true) */
export function useSeen(threshold = 0.25) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, seen]
}

/* a soft light that follows the pointer inside a tile */
function spot(e) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

/* the live week for the forecast tile: a typical office in Dehradun, from the public preview API */
let weekCache = null
let weekAsk = null
function useWeek() {
  const [w, setW] = useState(weekCache)
  useEffect(() => {
    if (weekCache) return
    let live = true
    weekAsk ??= api('/api/teaser?lat=30.3165&lon=78.0322&type=office')     // one request, however often the tile mounts
      .catch(() => ({ example: true, days: [1030, 1080, 1110, 1150, 1090, 650, 560].map((k, i) => ({ kwh: k, low: k * 0.7, high: k * 1.4, temp_max: 22 + i % 3, date: null })) }))
    weekAsk.then(r => { if (!r.example) weekCache = r; if (live) setW(r) })
    return () => { live = false }
  }, [])
  return w
}

/* smooth curve through points (Catmull-Rom as cubic Béziers) */
function smooth(pts) {
  return pts.map((p, i) => {
    if (!i) return `M${p[0]},${p[1]}`
    const a = pts[i - 2] || pts[i - 1], b = pts[i - 1], c = p, d = pts[i + 1] || p
    const c1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], c2 = [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6]
    return `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`
  }).join(' ')
}
/* The forecast tile's chart: a smooth glowing area, drawn in, with a light running along it. */
export function FlowArea({ days, seen = true }) {
  const W = 320, H = 120, P = 10
  const max = Math.max(...days.map(d => d.kwh)) * 1.25, min = Math.min(...days.map(d => d.kwh)) * 0.6
  const pts = days.map((d, i) => [P + (i * (W - 2 * P)) / (days.length - 1), H - P - ((d.kwh - min) / (max - min)) * (H - 2 * P)])
  const line = smooth(pts)
  return (
    <svg className={'flow' + (seen ? ' on' : '')} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <linearGradient id="flg" x1="0" x2="1"><stop offset="0" stopColor="#5CE1E6" /><stop offset="1" stopColor="#FF9A3D" /></linearGradient>
        <linearGradient id="fla" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF9A3D" stopOpacity=".35" /><stop offset="1" stopColor="#5CE1E6" stopOpacity="0" /></linearGradient>
      </defs>
      <path className="fl-area" d={`${line} L${W - P},${H} L${P},${H} Z`} fill="url(#fla)" />
      <path id="flpath" className="fl-line" d={line} pathLength="1" stroke="url(#flg)" />
      {motionOK() && <circle r="5" className="fl-run"><animateMotion dur="4.5s" repeatCount="indefinite" rotate="auto"><mpath href="#flpath" /></animateMotion></circle>}
    </svg>
  )
}

/* ---------- the hero ---------- */
export function NightHero({ nav, demo }) {
  const t = useT()
  const [pulse, setPulse] = useState(0)
  useEffect(() => {                         // a current runs across the field every few seconds
    if (!motionOK()) return
    const id = setInterval(() => setPulse(p => p + 1), 5200)
    return () => clearInterval(id)
  }, [])
  const next = e => {                       // smooth scroll to what the app does (instant in calm mode)
    const el = document.getElementById('features')
    if (!el) return
    e.preventDefault()
    el.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' })
  }
  return (
    <section className="night hero3">
      <ParticleField className="hero-field" level={0.75} warm={0.35} pulse={pulse} dark />
      <div className="horizon" aria-hidden="true" />
      <div className="streak" aria-hidden="true" />
      {nav}
      <div className="hero3-body">
        <p className="hero3-pill rise"><span className="live-dot" aria-hidden="true" />{t('Free for everyone in India, in English and हिंदी')}</p>
        <h1 className="hero3-title">{t('Know tomorrow’s electricity, today.')}</h1>
        <p className="hero3-lede">{t('{brand} forecasts the units and the bill for your home, school, shop or office, day by day, from your city’s weather.').replace('{brand}', BRAND)}</p>
        <div className="cta center hero3-cta">
          <Link to="/register" className="btn primary big glow">{t('Create a free account')}</Link>
          {demo}
        </div>
      </div>
      <a href="#features" className="hero3-next" onClick={next}><span>{t('See what it does')}</span><i aria-hidden="true" /></a>
    </section>
  )
}

/* ---------- four real numbers ---------- */
function Count({ to, seen, prefix = '' }) {
  const [v, setV] = useState(motionOK() ? 0 : to)
  useEffect(() => {
    if (!seen || !motionOK()) { if (seen) setV(to); return }
    let raf, t0
    const step = t => { t0 ??= t; const p = Math.min(1, (t - t0) / 1400); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [seen, to])
  return <>{prefix}{v.toLocaleString('en-IN')}</>
}
const STATS = [
  [1489, '', 'real buildings it was tested on'],
  [139, '', 'Indian homes and flats it learned from'],
  [14, '', 'days ahead, every day with a range'],
  [0, '₹', 'to use: free, no ads, no payments'],
]
export function NightStats() {
  const t = useT()
  const [ref, seen] = useSeen(0.4)
  return (
    <section ref={ref} className={'night stats3' + (seen ? ' in' : '')} aria-label={t('In numbers')}>
      {STATS.map(([n, pre, label], i) => (
        <div key={label} className="stat3" style={{ transitionDelay: `${i * 90}ms` }}>
          <b><Count to={n} seen={seen} prefix={pre} /></b><span>{t(label)}</span>
        </div>))}
    </section>
  )
}

/* ---------- what it does: a grid of tiles, each with a small moving picture ---------- */
export function Gauge() {
  return (
    <svg viewBox="0 0 160 92" className="pic gauge" aria-hidden="true">
      <path d="M14 84 A66 66 0 0 1 47 27" className="g-lo" /><path d="M49 26 A66 66 0 0 1 111 26" className="g-ok" />
      <path d="M113 27 A66 66 0 0 1 135 47" className="g-hi1" /><path d="M136 49 A66 66 0 0 1 146 84" className="g-hi2" />
      <g className="needle"><line x1="80" y1="84" x2="80" y2="30" /><circle cx="80" cy="84" r="6" /></g>
    </svg>
  )
}
export function Months() {
  const m = [14, 14, 17, 22, 27, 28, 24, 23, 22, 19, 15, 14]
  return <div className="pic months" aria-hidden="true">{m.map((v, i) => <i key={i} style={{ height: `${(v / 28) * 100}%`, animationDelay: `${i * 70}ms` }} />)}</div>
}
function Plan() {
  const rooms = [['a', 'Bedroom'], ['b', 'Bedroom'], ['c', 'Hall'], ['d', 'Kitchen'], ['e', 'Bath']]
  return <div className="pic plan" aria-hidden="true">{rooms.map(([k, l], i) => <span key={k} className={`r-${k}`} style={{ animationDelay: `${i * 0.5}s` }}>{l}</span>)}</div>
}
export function Appls() {
  const t = useT()
  const a = [['Ceiling fan', 70], ['Geyser', 34], ['Fridge', 13], ['Lights', 13], ['TV', 9]]
  return <ul className="pic appls" aria-hidden="true">{a.map(([n, v], i) => <li key={n}><span>{t(n)}</span><i style={{ width: `${v / 70 * 100}%`, animationDelay: `${i * 120}ms` }} /></li>)}</ul>
}
function Money() {
  return (
    <div className="pic money" aria-hidden="true">
      <div className="m-val"><span>1,240 kWh</span><span>₹9,920</span></div>
      <div className="m-sw"><i className="a">Units</i><i className="b">₹</i></div>
    </div>)
}
function Hindi() {
  return <div className="pic hindi" aria-hidden="true"><span className="h-a">A</span><span className="h-hi">अ</span></div>
}

const TILES = [
  { id: 'fc', wide: true, icon: 'bolt', title: 'Forecast the next 14 days', text: 'Units for each day, with a likely range, the busiest hour and the cost in ₹. Add last month’s bill and it follows your building.', to: '/app/forecast' },
  { id: 'bill', icon: 'bill', title: 'Is my bill normal?', text: 'Compare it with 116 real Indian homes, in the same season.', pic: Gauge },
  { id: 'plan', icon: 'plan', title: 'Plan before you build', text: 'A year of electricity, month by month, from last year’s weather.', pic: Months },
  { id: 'rooms', icon: 'home', title: 'Count rooms, not square metres', text: 'Say how many bedrooms, classrooms or cabins. We work out the area.', pic: Plan },
  { id: 'appl', icon: 'plug', title: 'Every appliance counts', text: 'Fans, geysers, irons, inverters: see what each one adds to the bill.', pic: Appls },
  { id: 'hi', icon: 'help', title: 'हिंदी में भी', text: 'Menus, questions and Watt’s summaries switch to Hindi with one tap.', pic: Hindi, wideLast: true },
  { id: 'money', icon: 'print', title: 'Units or rupees, and a report to print', text: 'Enter your rate once; every result shows ₹. Print or save any result as a clean PDF.', pic: Money },
]
export function NightBento() {
  const t = useT()
  const [ref, seen] = useSeen(0.15)
  const week = useWeek()
  return (
    <section ref={ref} id="features" className={'night bento3' + (seen ? ' in' : '')} aria-labelledby="bento-h">
      <h2 id="bento-h">{t('Everything about your electricity, in one place')}</h2>
      <div className="bento-grid">
        {TILES.map((x, i) => {
          const Pic = x.pic
          return (
            <article key={x.id} className={'tile3' + (x.wide ? ' wide' : '') + (x.wideLast ? ' wide-last' : '')} onPointerMove={spot} style={{ transitionDelay: `${i * 80}ms` }}>
              <div className="tile3-pic">{x.id === 'fc' ? (week ? <FlowArea days={week.days} seen={seen} /> : null) : <Pic />}</div>
              <div className="tile3-text">
                <h3><Icon name={x.icon} size={18} /> {t(x.title)}</h3>
                <p>{t(x.text)}</p>
              </div>
            </article>)
        })}
      </div>
    </section>
  )
}
