import Watt from './Watt.jsx'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, fmt } from '../api.js'
import { getPrefs, motionOK, resolvedTheme, setPrefs } from '../prefs.js'
import { setLang, useT } from '../i18n.js'

/* ---------- icons (simple strokes, 24px grid) ---------- */
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  plan: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6M4 21h16',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  user: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  info: 'M12 16v-4M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
  back: 'M15 18l-6-6 6-6',
  check: 'M20 6L9 17l-5-5',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  plug: 'M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  bill: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  help: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
  next: 'M9 18l6-6-6-6',
  close: 'M18 6L6 18M6 6l12 12',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  building: 'M4 21V4h10v17M14 9h6v12M7.5 8h3M7.5 12h3M7.5 16h3M16.5 13h1M16.5 17h1M2 21h20',
  scan: 'M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  sound: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  pause: 'M8 5v14M16 5v14',
  stop: 'M6 6h12v12H6z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
}
export function Icon({ name, size = 20, fill = false }) {
  return (
    <svg data-icon={name} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={P[name]} /></svg>
  )
}

export function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="7" cy="16" r="3.5" fill="#FFB547" />
      <path d="M10 16c6 0 6-8 12-8" stroke="var(--line2)" strokeWidth="2.2" fill="none" />
      <path d="M10 16c6 0 6 8 12 8" stroke="#FFB547" strokeWidth="2.2" fill="none" />
      <circle cx="24.5" cy="8" r="2.6" fill="var(--line2)" /><circle cx="24.5" cy="24" r="3.5" fill="#5CE1E6" />
    </svg>
  )
}

/* ---------- generated avatars: 12 designs, no uploads ---------- */
const PALETTES = [['#FFB547', '#FF7A3D'], ['#5CE1E6', '#2E8FD8'], ['#B79CFF', '#6C5CE7'], ['#FF8FA3', '#E2557A'],
  ['#9BE15D', '#3FA34D'], ['#FFD86B', '#E8A33D'], ['#6EE7F9', '#5B8DEF'], ['#F7A072', '#C8553D'],
  ['#A0E7E5', '#4AA3A2'], ['#FFC6FF', '#BD7BE8'], ['#C3F584', '#6BAA75'], ['#FFE3A3', '#F4A259']]
export function GeneratedAvatar({ seed = 0, name = '', size = 40 }) {
  const [a, b] = PALETTES[seed % 12], id = `av${seed}-${size}`
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?'
  const motif = seed % 3
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label="Avatar">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${id})`} />
      {motif === 0 && <path d="M2 26c6-6 10 6 18 0s12 6 18 0" stroke="rgba(11,18,32,.25)" strokeWidth="3" fill="none" />}
      {motif === 1 && <circle cx="31" cy="9" r="9" fill="rgba(255,255,255,.22)" />}
      {motif === 2 && <path d="M0 30L40 10v30H0z" fill="rgba(11,18,32,.16)" />}
      <text x="20" y="26.5" textAnchor="middle" fontSize="17" fontWeight="700" fill="#0B1220" fontFamily="Archivo Variable, sans-serif">{initial}</text>
    </svg>
  )
}
export function Avatar({ user, size = 40 }) {
  const av = user?.avatar
  const [broken, setBroken] = useState(false)
  if (av?.source === 'google' && av.url && !broken)
    return <img src={av.url} width={size} height={size} alt="Profile photo" referrerPolicy="no-referrer"
      style={{ borderRadius: '50%', objectFit: 'cover', display: 'block' }} onError={() => setBroken(true)} />
  return <GeneratedAvatar seed={av?.seed ?? 0} name={user?.display_name || user?.email} size={size} />
}

/* ---------- numbers that count up once ---------- */
/* A number that rolls to its value: from 0 the first time, then from whatever it showed before,
   so typing a new rate or switching units ↔ ₹ visibly moves the figure. Instant in calm mode. */
export function CountUp({ value, digits = 0 }) {
  const shown = useRef(motionOK() ? 0 : value)
  const [v, setV] = useState(shown.current)
  useEffect(() => {
    const from = shown.current
    if (!motionOK() || from === value || !Number.isFinite(value)) { shown.current = value; setV(value); return }
    let raf, start
    const step = ts => {
      start ??= ts
      const k = Math.min(1, (ts - start) / 900)
      shown.current = from + (value - from) * (1 - (1 - k) ** 3)
      setV(shown.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{fmt(v, digits)}</>
}

/* ---------- notices ---------- */
export function Notices({ items }) {
  if (!items?.length) return null
  return <div style={{ display: 'grid', gap: '.6rem' }}>{items.map((w, i) => (
    <div key={i} className={'notice' + (/^No bill|typical range/.test(w) ? ' info' : '')}>
      <Icon name={/^No bill|typical range/.test(w) ? 'info' : 'alert'} size={18} /><span>{w}</span>
    </div>))}</div>
}

/* ---------- place search (Open-Meteo geocoding through our API) ---------- */
export function PlaceSearch({ value, onChange }) {
  const [q, setQ] = useState(value?.label || '')
  const [res, setRes] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const timer = useRef(0)
  useEffect(() => {
    clearTimeout(timer.current)
    if (q.trim().length < 2 || q === value?.label) { setRes([]); return }
    timer.current = setTimeout(async () => {
      setBusy(true); setErr('')
      try { setRes((await api('/api/geocode?q=' + encodeURIComponent(q.trim()))).results) }
      catch (e) { setErr(e.message) }
      finally { setBusy(false) }
    }, 350)
    return () => clearTimeout(timer.current)
  }, [q, value])
  const label = r => [r.name, r.admin1, r.country].filter(Boolean).join(', ')
  return (
    <div className="place">
      <label className="field"><span>City or town</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Start typing, for example Dehradun" autoComplete="off" id="place" />
      </label>
      {busy && <p className="mute" style={{ marginTop: '.5rem' }}>Searching…</p>}
      {err && <p className="err" style={{ marginTop: '.5rem' }}>{err}</p>}
      {!!res.length && <ul className="place-list" role="listbox" aria-label="Matching places">{res.map((r, i) => (
        <li key={i}><button type="button" onClick={() => { const v = { lat: r.lat, lon: r.lon, label: label(r) }; onChange(v); setQ(v.label); setRes([]) }}>
          <Icon name="pin" size={18} /><span><b>{r.name}</b> <span className="mute">{[r.admin1, r.country].filter(Boolean).join(', ')}</span></span>
        </button></li>))}</ul>}
      {!busy && !res.length && q.length >= 2 && q !== value?.label && !err && <p className="mute" style={{ marginTop: '.5rem' }}>No places found yet. Try another spelling.</p>}
      {value && q === value.label && <p className="badge cyan" style={{ marginTop: '.6rem' }}><Icon name="check" size={14} /> {value.label}</p>}
    </div>
  )
}

/* ---------- daily forecast chart: range band + line, draws itself in ---------- */
export function DailyChart({ days, actuals = {} }) {
  const box = useRef(null)
  const [w, setW] = useState(640)
  const [hover, setHover] = useState(null)
  useLayoutEffect(() => { setW(box.current.clientWidth || 640); const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(box.current); return () => ro.disconnect() }, [])
  const h = 280, pl = 52, pr = 16, pt = 18, pb = 44
  const act = days.map(d => actuals[d.date] ?? null)
  const max = Math.max(...days.map(d => d.high), ...act.filter(v => v != null)) * 1.08
  const X = i => pl + (days.length === 1 ? (w - pl - pr) / 2 : i * (w - pl - pr) / (days.length - 1))
  const Y = v => pt + (1 - v / max) * (h - pt - pb)
  const hi = days.map((d, i) => `${X(i)},${Y(d.high)}`), lo = days.map((d, i) => `${X(i)},${Y(d.low)}`).reverse()
  const line = 'M' + days.map((d, i) => `${X(i)},${Y(d.kwh)}`).join(' L')
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(k => max * k)
  const dname = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short' })
  const dnum = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  return (
    <div ref={box} className="chart" onMouseLeave={() => setHover(null)}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Daily forecast chart. ${days.map((d, i) => `${dname(d.date)} ${dnum(d.date)}: ${fmt(d.kwh)} kWh${act[i] != null ? `, meter read ${fmt(act[i])}` : ''}`).join(', ')}`}>
        <defs><linearGradient id="bandg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5CE1E6" stopOpacity=".28" /><stop offset="1" stopColor="#5CE1E6" stopOpacity=".06" /></linearGradient></defs>
        {ticks.map((t, i) => <g key={i}><line x1={pl} x2={w - pr} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeDasharray={i ? '3 5' : ''} />
          <text x={pl - 8} y={Y(t) + 4} textAnchor="end" className="ax">{fmt(t)}</text></g>)}
        <path d={`M${hi.join(' L')} L${lo.join(' L')}Z`} fill="url(#bandg)" className="grow" />
        {hover != null && <line className="xhair" x1={X(hover)} x2={X(hover)} y1={pt} y2={h - pb} />}
        <path d={line} fill="none" stroke="var(--cyan)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" pathLength="1" className="draw" />
        {(() => { const b = days.reduce((m, d, i) => (d.kwh > days[m].kwh ? i : m), 0); return <circle className="busiest" cx={X(b)} cy={Y(days[b].kwh)} r="6" aria-hidden="true" /> })()}
        {days.map((d, i) => (
          <g key={d.date}>
            <circle cx={X(i)} cy={Y(d.kwh)} r={hover === i ? 6 : 4} fill="var(--bg)" stroke="var(--cyan)" strokeWidth="2.5" className="pop" style={{ animationDelay: `${0.5 + i * 0.05}s` }} />
            {(days.length <= 8 || i % 2 === 0) && <text x={X(i)} y={h - 22} textAnchor="middle" className="ax">{dname(d.date)}</text>}
            {(days.length <= 8 || i % 2 === 0) && <text x={X(i)} y={h - 6} textAnchor="middle" className="ax">{dnum(d.date)}</text>}
            {act[i] != null && <path d={`M${X(i)},${Y(act[i]) - 7} l7,7 l-7,7 l-7,-7z`} className="act-pt pop" style={{ animationDelay: `${0.2 + i * 0.05}s` }} />}
            <rect x={X(i) - 18} y={pt} width="36" height={h - pt - pb} fill="transparent" onMouseEnter={() => setHover(i)} aria-hidden="true" />
          </g>))}
        <text x={pl - 8} y={10} textAnchor="end" className="ax">kWh</text>
      </svg>
      {hover !== null && (
        <div className="ctip" style={{ left: Math.min(Math.max(X(hover) - 90, 0), w - 180) }}>
          <b>{dname(days[hover].date)} {dnum(days[hover].date)}</b>
          <span>{fmt(days[hover].kwh)} kWh</span>
          <span className="mute">Likely {fmt(days[hover].low)} to {fmt(days[hover].high)}</span>
          {act[hover] != null && <span className="act-tip">Meter read {fmt(act[hover])} kWh</span>}
          <span className="mute">{days[hover].temp_min}° to {days[hover].temp_max}°C</span>
        </div>)}
    </div>
  )
}

/* ---------- month by month: units as bars, bill (or temperature) as a line on a second axis ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const rs = v => '₹' + Math.round(v).toLocaleString('en-IN')
function niceMax(v) {               // axis top with 4 readable steps: 2390 → 2400 (600s), 31 → 40 (10s)
  if (!(v > 0)) return 4
  const raw = v / 4, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(c => n <= c + 1e-9) * p * 4
}
export function MonthCombo({ months, bills }) {
  const box = useRef(null)
  const [w, setW] = useState(640)
  const [hover, setHover] = useState(null)
  useLayoutEffect(() => { setW(box.current.clientWidth || 640); const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(box.current); return () => ro.disconnect() }, [])
  const hasRange = months.some(m => m.low != null)
  const temps = months.every(m => m.temp_mean != null) ? months.map(m => m.temp_mean) : null
  const line = bills ? { vals: bills, label: 'Bill (₹)', tick: rs, key: 'bill' } : temps ? { vals: temps, label: 'Temperature (°C)', tick: v => `${Math.round(v)}°`, key: 'temp' } : null
  const narrow = w < 520
  const h = 290, pl = narrow ? 40 : 52, pr = line ? (narrow ? 44 : 60) : 14, pt = 20, pb = 30
  const maxL = niceMax(Math.max(...months.map(m => m.high ?? m.kwh)) * 1.05)
  const lineMin = line && line.key === 'temp' ? Math.min(0, Math.floor(Math.min(...line.vals) / 10) * 10) : 0
  const maxR = line ? niceMax(Math.max(...line.vals) * 1.05) : 1
  const slot = (w - pl - pr) / 12, bw = Math.min(30, slot * 0.56)
  const X = i => pl + slot * (i + 0.5)
  const YL = v => pt + (1 - v / maxL) * (h - pt - pb)
  const YR = v => pt + (1 - (v - lineMin) / (maxR - lineMin)) * (h - pt - pb)
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  const kfmt = v => (maxL >= 10000 ? `${fmt(v / 1000, v % 1000 ? 1 : 0)}k` : fmt(v))
  const path = line && 'M' + line.vals.map((v, i) => `${X(i)},${YR(v)}`).join(' L')
  const m = hover != null ? months[hover] : null
  return (
    <div className="combo">
      <div className="combo-legend" aria-hidden="true">
        <span><i className="lg-bar" />Units (kWh){hasRange ? ', with likely range' : ''}</span>
        {line && <span><i className={'lg-line ' + line.key} />{line.label}</span>}
      </div>
      <div ref={box} className="chart" onMouseLeave={() => setHover(null)}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Month by month: ${months.map((mm, i) => `${MONTHS_LONG[mm.month - 1]} ${fmt(mm.kwh)} kWh${bills ? `, bill ${rs(bills[i])}` : ''}`).join('; ')}`}>
          <defs><linearGradient id="mbarg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--amber)" /><stop offset="1" stopColor="var(--ember)" /></linearGradient></defs>
          {ticks.map((k, i) => <g key={i}>
            <line x1={pl} x2={w - pr} y1={YL(maxL * k)} y2={YL(maxL * k)} stroke="var(--line)" strokeDasharray={i ? '3 5' : ''} />
            <text x={pl - 8} y={YL(maxL * k) + 4} textAnchor="end" className="ax">{kfmt(maxL * k)}</text>
            {line && <text x={w - pr + 8} y={YL(maxL * k) + 4} className={'ax ax-' + line.key}>{line.tick(lineMin + (maxR - lineMin) * k)}</text>}
          </g>)}
          <text x={pl - 8} y={10} textAnchor="end" className="ax">kWh</text>
          {line?.key === 'temp' && <text x={w - pr + 8} y={10} className="ax ax-temp">°C</text>}
          {months.map((mm, i) => (
            <g key={mm.month} className={hover === i ? 'mb on' : 'mb'}>
              {hover === i && <rect x={X(i) - slot / 2 + 1} y={pt} width={slot - 2} height={h - pt - pb} rx="6" className="mb-hover" />}
              <rect x={X(i) - bw / 2} y={YL(mm.kwh)} width={bw} height={Math.max(0, YL(0) - YL(mm.kwh))} rx={Math.min(6, bw / 3)} fill="url(#mbarg)" className="mb-bar" style={{ animationDelay: `${i * 0.04}s` }} />
              {mm.low != null && <path d={`M${X(i)},${YL(mm.high)} V${YL(mm.low)} M${X(i) - 5},${YL(mm.high)} h10 M${X(i) - 5},${YL(mm.low)} h10`} className="mb-range" />}
              <text x={X(i)} y={h - 10} textAnchor="middle" className="ax">{narrow ? MONTHS[mm.month - 1][0] : MONTHS[mm.month - 1]}</text>
            </g>))}
          {line && <>
            {line.key === 'bill' ? <path d={path} fill="none" className="mline bill draw" pathLength="1" /> : <path d={path} fill="none" className="mline temp" />}
            {line.vals.map((v, i) => <circle key={i} cx={X(i)} cy={YR(v)} r={hover === i ? 5.5 : 3.5} className={'mdot ' + line.key + ' pop'} style={{ animationDelay: `${0.6 + i * 0.04}s` }} />)}
          </>}
          {months.map((mm, i) => <rect key={'h' + i} x={X(i) - slot / 2} y={pt} width={slot} height={h - pt - pb} fill="transparent" onMouseEnter={() => setHover(i)} aria-hidden="true" />)}
        </svg>
        {m && (
          <div className="ctip" style={{ left: Math.min(Math.max(X(hover) - 90, 0), w - 180) }}>
            <b>{MONTHS_LONG[m.month - 1]}</b>
            <span>{fmt(m.kwh)} kWh</span>
            {m.low != null && <span className="mute">Likely {fmt(m.low)} to {fmt(m.high)}</span>}
            {bills && <span>Bill about {rs(bills[hover])}</span>}
            {m.temp_mean != null && <span className="mute">Average {m.temp_mean}°C{m.humidity != null ? `, humidity ${m.humidity}%` : ''}</span>}
          </div>)}
      </div>
      <ul className="sr">{months.map((mm, i) => <li key={i}>{MONTHS_LONG[mm.month - 1]}: {fmt(mm.kwh)} kWh{mm.low != null ? `, likely ${fmt(mm.low)} to ${fmt(mm.high)}` : ''}{bills ? `, bill about ${rs(bills[i])}` : ''}</li>)}</ul>
    </div>
  )
}

export function useToast() {
  const [msg, setMsg] = useState('')
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 2800); return () => clearTimeout(t) }, [msg])
  return [msg ? <div className="toast" role="status">{msg}</div> : null, setMsg]
}

/* ---------- light / dark switch ---------- */
export function useTheme() {
  const [t, setT] = useState(resolvedTheme())
  useEffect(() => { const f = () => setT(resolvedTheme()); window.addEventListener('ef-theme', f); return () => window.removeEventListener('ef-theme', f) }, [])
  return t
}
// English / हिंदी switch. Shows the other language's name, in that language, so anyone can find it.
export function LangButton({ className = 'langbtn' }) {
  const t = useT()
  const other = t.lang === 'hi' ? 'en' : 'hi'
  return (
    <button type="button" className={className} onClick={() => setLang(other)} title={other === 'hi' ? 'हिंदी में देखें' : 'Switch to English'}>
      <span className="lang-ic" aria-hidden="true">{other === 'hi' ? 'अ' : 'A'}</span>
      <span className="lang-name" lang={other}>{other === 'hi' ? 'हिंदी' : 'English'}</span>
      <span className="sr-only">{other === 'hi' ? ' (Switch to Hindi)' : ' (अंग्रेज़ी में देखें)'}</span>
    </button>
  )
}

export function ThemeButton({ label = false }) {
  const t = useTheme()
  const tt = useT()
  const next = t === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className="themebtn" onClick={() => setPrefs({ ...getPrefs(), theme: next })} aria-label={tt(`Switch to ${next} mode`)} title={tt(`Switch to ${next} mode`)}>
      <span className="theme-ic" key={t}><Icon name={t === 'dark' ? 'sun' : 'moon'} /></span>{label && <span>{tt(t === 'dark' ? 'Light mode' : 'Dark mode')}</span>}
    </button>
  )
}

/* ---------- floor area in m² or ft² (always sent to the server in m²) ---------- */
const FT2 = 10.7639
export function AreaField({ id, label, value, onChange, hint, placeholder, helper = false }) {
  const [unit, setUnit] = useState(getPrefs().unit || 'm2')
  const [disp, setDisp] = useState(() => (value ? (unit === 'ft2' ? String(Math.round(value * FT2)) : String(value)) : ''))
  useEffect(() => {        // the value was set from outside (the floor-area helper): show it
    const shown = disp === '' ? null : unit === 'ft2' ? Number(disp) / FT2 : Number(disp)
    if (value !== '' && value != null && (shown == null || Math.abs(Number(value) - shown) > 0.6)) setDisp(unit === 'ft2' ? String(Math.round(Number(value) * FT2)) : String(Math.round(Number(value))))
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const change = v => { setDisp(v); onChange(v === '' ? '' : String(unit === 'ft2' ? Number(v) / FT2 : Number(v))) }
  const switchTo = u => {
    if (u === unit) return
    setUnit(u); setPrefs({ ...getPrefs(), unit: u })
    if (value) setDisp(u === 'ft2' ? String(Math.round(Number(value) * FT2)) : String(Math.round(Number(value))))
  }
  const tt = useT()
  const m2 = Number(value)
  const other = !value ? hint
    : m2 < 10 ? tt('That’s smaller than one room. Check the number, and whether it’s in m² or ft².')
      : tt.lang === 'hi' ? (unit === 'ft2' ? `लगभग ${fmt(m2)} m²।` : `लगभग ${fmt(m2 * FT2)} वर्ग फ़ुट।`)
        : unit === 'ft2' ? `About ${fmt(m2)} m².` : `About ${fmt(m2 * FT2)} square feet.`
  return (
    <div className="area-wrap">
      <label className="field" htmlFor={id}>
        <span className="area-head">{label}
          <span className="unit-switch" role="group" aria-label="Unit">
            <button type="button" aria-pressed={unit === 'm2'} onClick={() => switchTo('m2')}>m²</button>
            <button type="button" aria-pressed={unit === 'ft2'} onClick={() => switchTo('ft2')}>ft²</button>
          </span></span>
        <input id={id} type="number" min="1" inputMode="decimal" value={disp} onChange={e => change(e.target.value)} placeholder={placeholder} />
        <small className={value && m2 < 10 ? 'warn-text' : ''}>{other}</small>
      </label>
      {helper && <AreaHelper unit={unit} onUse={m2 => onChange(String(Math.round(m2)))} />}
    </div>
  )
}

/* "Don't know the floor area?": length x width of one floor, times the number of floors. */
function AreaHelper({ unit, onUse }) {
  const t = useT()
  const hi = t.lang === 'hi'
  const [h, setH] = useState({ len: '', wid: '', floors: '1' })
  const u = unit === 'ft2' ? (hi ? 'फ़ुट' : 'feet') : (hi ? 'मीटर' : 'metres')
  const one = Number(h.len) * Number(h.wid)
  const total = one * Number(h.floors)
  const m2 = unit === 'ft2' ? total / FT2 : total
  return (
    <details className="area-help">
      <summary>{t('Don’t know the floor area? Work it out')}</summary>
      <div className="ah-grid">
        <label className="field"><span>{hi ? `एक मंज़िल की लंबाई (${u})` : `Length of one floor (${u})`}</span><input type="number" min="0" inputMode="decimal" value={h.len} onChange={e => setH({ ...h, len: e.target.value })} /></label>
        <label className="field"><span>{hi ? `चौड़ाई (${u})` : `Width (${u})`}</span><input type="number" min="0" inputMode="decimal" value={h.wid} onChange={e => setH({ ...h, wid: e.target.value })} /></label>
        <label className="field"><span>{t('Floors')}</span><input type="number" min="1" max="200" value={h.floors} onChange={e => setH({ ...h, floors: e.target.value })} /></label>
      </div>
      <div className="ah-out">
        <span className="mute small">{total > 0 ? `${fmt(Number(h.len))} × ${fmt(Number(h.wid))} × ${fmt(Number(h.floors))} ${hi ? 'मंज़िलें' : 'floors'} = ${fmt(total)} ${unit === 'ft2' ? 'ft²' : 'm²'}` : (hi ? 'कदमों से नापें या फ़ीता लें। मोटा अंदाज़ा भी चलेगा।' : 'Pace it out or use a measuring tape. A rough number is fine.')}</span>
        <button type="button" className="btn ghost sm" disabled={!(m2 >= 10)} onClick={() => onUse(m2)}>{t('Use this')}</button>
      </div>
    </details>
  )
}

/* ---------- a short burst of sparks, e.g. when a result is ready or a profile is saved ---------- */
export function Sparkle({ color = 'var(--amber)' }) {
  if (!motionOK()) return null
  return <span className="sparkle" aria-hidden="true">{Array.from({ length: 10 }, (_, i) =>
    <i key={i} style={{ '--a': `${i * 36}deg`, '--d': `${28 + (i % 3) * 10}px`, background: i % 2 ? 'var(--cyan)' : color }} />)}</span>
}

/* ---------- shimmering placeholders while data loads ---------- */
/* A wizard step that slides in from the side you are moving towards. */
export function StepSlide({ step, children }) {
  const prev = useRef(step)
  const dir = step >= prev.current ? 'fwd' : 'back'
  useEffect(() => { prev.current = step }, [step])
  return <div key={step} className={'step-in ' + dir}>{children}</div>
}

/* The side panel next to a form on wide screens: your answers so far, a tip from Watt, and
   what you will get. On phones and narrow windows it is hidden (the form already says it all). */
export function FormAside({ rows, tip, gets, onEdit }) {
  const t = useT()
  return (
    <aside className="faside" aria-label={t('Your answers so far')}>
      <div className="faside-card">
        <h2 className="faside-h">{t('Your answers so far')}</h2>
        <dl className="faside-rows">
          {rows.map((r, i) => (
            <div key={r.label} className={r.value ? 'set' : ''}>
              <dt>{t(r.label)}</dt>
              <dd>{r.value || <span className="mute">{t('Not yet')}</span>}
                {r.value && onEdit && r.step != null && <button type="button" className="faside-edit" onClick={() => onEdit(r.step)}>{t('Change')}</button>}</dd>
            </div>))}
        </dl>
      </div>
      {tip && <div className="faside-tip" key={tip}><Watt mood="look" size={44} /><p>{t(tip)}</p></div>}
      {gets && <div className="faside-gets"><h3>{t('You’ll get')}</h3><ul className="checks">{gets.map(g => <li key={g}><Icon name="check" size={16} /> {t(g)}</li>)}</ul></div>}
    </aside>
  )
}

export function Skeleton({ rows = 3, height = '4.2rem' }) {
  return <div className="skel" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} style={{ height }} />)}</div>
}

/* ---------- a card that tilts slightly towards the cursor, with a soft light following it ---------- */
export function useTilt(max = 5) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !motionOK() || window.matchMedia('(hover: none)').matches) return
    const move = e => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
      el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`)
      el.style.setProperty('--rx', `${(0.5 - y) * max}deg`); el.style.setProperty('--ry', `${(x - 0.5) * max}deg`)
    }
    const leave = () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg') }
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) }
  }, [max])
  return ref
}
