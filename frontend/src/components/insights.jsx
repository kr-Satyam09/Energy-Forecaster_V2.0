import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fmt } from '../api.js'
import { DEFAULT_TARIFF, loadTariff, periodBill, rupees, saveTariff, tariffReady, yearBills } from '../tariff.js'
import { CountUp, Icon } from './ui.jsx'
import { TARIFF_PRESETS, presetTariff } from '../tariffs.js'
import { useT } from '../i18n.js'

/* ---------- tariff entry (remembered on this device) ---------- */
/* Fill the rates from a known electricity company's published home tariff (see tariffs.js). */
function PresetPicker({ t, set }) {
  const tr = useT()
  const [id, setId] = useState(t.preset || '')
  const [kw, setKw] = useState(2)
  const p = TARIFF_PRESETS.find(x => x.id === id)
  return (
    <div className="preset">
      <div className="row2">
        <label className="field"><span>{tr('Your electricity company')} <span className="mute">{tr('(optional)')}</span></span>
          <select id="tariff-preset" value={id} onChange={e => setId(e.target.value)}>
            <option value="">{tr('Choose, or type your own rates below')}</option>
            {TARIFF_PRESETS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select></label>
        {p && p.id !== 'msedcl' && <label className="field"><span>{tr('Sanctioned load (kW)')}</span>
          <input id="tariff-kw" type="number" min="0.5" max="50" step="0.5" value={kw} onChange={e => setKw(e.target.value)} />
          <small>{tr('It’s on your bill. Most homes have 1 to 5 kW.')}</small></label>}
      </div>
      {p && <>
        <button type="button" className="btn ghost sm" onClick={() => set(presetTariff(id, kw, t))}>{tr('Fill in these rates')}</button>
        <p className="mute small">{tr('Fixed charge')}: {p.fixedText}. {p.extra} <br />{tr('Source')}: {p.source}. {tr('Rates change: compare with your latest bill.')}</p>
      </>}
    </div>
  )
}

function TariffForm({ t, set }) {
  const up = (k, v) => set({ ...t, [k]: v, preset: undefined })
  const upSlab = (i, k, v) => set({ ...t, slabs: t.slabs.map((s, j) => (j === i ? { ...s, [k]: v } : s)) })
  return (
    <div className="tariff">
      <PresetPicker t={t} set={set} />
      <div className="switch" role="group" aria-label="How your bill charges units">
        <button type="button" aria-pressed={t.mode === 'flat'} onClick={() => up('mode', 'flat')}>One rate per unit</button>
        <button type="button" aria-pressed={t.mode === 'slabs'} onClick={() => up('mode', 'slabs')}>Slab rates</button>
      </div>
      {t.mode === 'flat' ? (
        <label className="field"><span>Rate per unit (₹/kWh)</span><input type="number" min="0" step="any" inputMode="decimal" value={t.rate} onChange={e => up('rate', e.target.value)} placeholder="For example 7.5" /></label>
      ) : (
        <div className="slabs">
          {t.slabs.map((s, i) => {
            const last = i === t.slabs.length - 1
            const from = i === 0 ? 0 : Number(t.slabs[i - 1].upto) || 0
            return (
              <div key={i} className="slab">
                <span className="mute narrow">{last ? `Above ${fmt(from)} units` : `${fmt(from)} to`}</span>
                {!last && <input aria-label="Slab upper limit in units" type="number" min="1" value={s.upto ?? ''} onChange={e => upSlab(i, 'upto', e.target.value)} />}
                <input aria-label="Rate in rupees per unit" type="number" min="0" step="any" inputMode="decimal" value={s.rate} placeholder="₹/unit" onChange={e => upSlab(i, 'rate', e.target.value)} />
                {t.slabs.length > 2 && <button type="button" className="iconbtn" aria-label="Remove slab" onClick={() => set({ ...t, slabs: t.slabs.filter((_, j) => j !== i).map((x, j, a) => (j === a.length - 1 ? { ...x, upto: null } : x)) })}>×</button>}
              </div>
            )
          })}
          <button type="button" className="btn quiet" onClick={() => { const sl = [...t.slabs]; sl.splice(sl.length - 1, 0, { upto: '', rate: '' }); set({ ...t, slabs: sl }) }}>Add a slab</button>
        </div>
      )}
      <div className="row2">
        <label className="field"><span>Fixed charge per month (₹) <span className="mute">(optional)</span></span><input type="number" min="0" step="any" value={t.fixed} onChange={e => up('fixed', e.target.value)} /></label>
        <label className="field"><span>Tax and duty (%) <span className="mute">(optional)</span></span><input type="number" min="0" max="100" step="any" value={t.taxPct} onChange={e => up('taxPct', e.target.value)} /></label>
      </div>
      <p className="mute small">Copy these from your latest electricity bill. Real bills can also include fuel surcharges or meter rent, so treat the result as an estimate.</p>
    </div>
  )
}

/* The rates live on this device only. Every part of the page that shows ₹ shares them,
   so the month chart and the star comparison update as soon as rates are typed. */
const TARIFF_EVENT = 'ef-tariff-change'
export function useTariff() {
  const [t, setT] = useState(loadTariff)
  useEffect(() => {
    const on = e => setT(e.detail)
    window.addEventListener(TARIFF_EVENT, on)
    return () => window.removeEventListener(TARIFF_EVENT, on)
  }, [])
  const set = n => { saveTariff(n); window.dispatchEvent(new CustomEvent(TARIFF_EVENT, { detail: n })) }
  return [t, set, tariffReady(t)]
}

/* kind: 'period' (units over `days`, with optional low/high), or 'year' (12 monthly units) */
export function BillPanel({ kind, units, days, low, high, monthly }) {
  const [t, set] = useTariff()
  const [open, setOpen] = useState(tariffReady(loadTariff()))
  const ready = tariffReady(t)
  let summary = null
  if (ready && kind === 'period') {
    const b = periodBill(units, days, t)
    summary = (
      <div className="bill-out">
        <div className="bill-big"><span className="mute">Estimated bill for these {days} days</span><b>₹<CountUp value={b.total} /></b>
          {low != null && <em className="mute">Likely {rupees(periodBill(low, days, t).total)} to {rupees(periodBill(high, days, t).total)}</em>}</div>
        <div className="bill-split narrow"><span>Energy {rupees(b.energy)}</span><span>Fixed {rupees(b.fixed)}</span><span>Tax {rupees(b.tax)}</span></div>
        <p className="mute small">For a full month at this rate: about {rupees(periodBill(units / days * 30.44, 30.44, t).total)}.</p>
      </div>)
  } else if (ready && kind === 'year') {
    const y = yearBills(monthly, t)
    summary = (
      <div className="bill-out">
        <div className="bill-big"><span className="mute">Estimated bills for a year</span><b>₹<CountUp value={y.total} /></b><em className="mute">about {rupees(y.total / 12)} a month on average</em></div>
        <p className="mute small">The line on the month-by-month chart above now shows each month’s bill.</p>
      </div>)
  }
  return (
    <div className="card bill">
      <button type="button" className="bill-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span className="mode-ic sm amber"><span aria-hidden="true" style={{ fontWeight: 700 }}>₹</span></span>
        <span><b>Estimate my bill</b><small className="mute">{ready ? 'Using the rates you entered' : 'Enter the rates from your electricity bill'}</small></span>
        <Icon name="back" size={18} />
      </button>
      {open && <><TariffForm t={t} set={set} />{summary}
        {ready && <button type="button" className="btn ghost" onClick={() => set({ ...DEFAULT_TARIFF })}>Clear rates</button>}</>}
    </div>
  )
}

/* ---------- hour-by-hour curve for one day ---------- */
const short = h => (h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`)
function HourChart({ vals, lo, hi, max, at, onHover }) {
  const box = useRef(null)
  const [w, setW] = useState(640)
  useLayoutEffect(() => { setW(box.current.clientWidth || 640); const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(box.current); return () => ro.disconnect() }, [])
  const h = 210, pl = 40, pr = 12, pt = 24, pb = 26
  const X = i => pl + i * (w - pl - pr) / 23
  const Y = v => pt + (1 - v / max) * (h - pt - pb)
  // smooth curve through the points (Catmull-Rom turned into Bézier pieces)
  const smooth = pts => pts.reduce((d, p, i, a) => {
    if (i === 0) return `M${p[0]},${p[1]}`
    const p0 = a[i - 2] || a[i - 1], p1 = a[i - 1], p3 = a[i + 1] || p
    const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6], c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6]
    return `${d} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p[0]},${p[1]}`
  }, '')
  const top = smooth(hi.map((v, i) => [X(i), Y(v)]))
  const bottom = smooth(lo.map((v, i) => [X(i), Y(v)]).reverse()).replace(/^M/, 'L')
  const ticks = [0, 0.5, 1].map(k => max * k)
  return (
    <div ref={box} className="chart hchart" onMouseLeave={() => onHover(null)}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <defs><linearGradient id="hbandg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--cyan)" stopOpacity=".26" /><stop offset="1" stopColor="var(--cyan)" stopOpacity=".05" /></linearGradient></defs>
        {ticks.map((t, i) => <g key={i}><line x1={pl} x2={w - pr} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeDasharray={i ? '3 5' : ''} />
          <text x={pl - 6} y={Y(t) + 4} textAnchor="end" className="ax">{fmt(t, t < 10 && t > 0 ? 1 : 0)}</text></g>)}
        <path d={`${top} ${bottom} Z`} fill="url(#hbandg)" className="grow" />
        <path d={smooth(vals.map((v, i) => [X(i), Y(v)]))} fill="none" stroke="var(--cyan)" strokeWidth="2.5" strokeLinecap="round" pathLength="1" className="draw" />
        <line x1={X(at)} x2={X(at)} y1={pt} y2={h - pb} stroke="var(--amber)" strokeDasharray="3 4" opacity=".7" />
        <circle cx={X(at)} cy={Y(vals[at])} r="5.5" fill="var(--bg)" stroke="var(--amber)" strokeWidth="2.5" />
        {vals.map((_, i) => i % 3 === 0 && <text key={i} x={X(i)} y={h - 6} textAnchor="middle" className="ax">{short(i)}</text>)}
        <text x={pl - 6} y={8} textAnchor="end" className="ax">kWh</text>
        {vals.map((_, i) => <rect key={'r' + i} x={X(i) - (w - pl - pr) / 46} y={pt} width={(w - pl - pr) / 23} height={h - pt - pb} fill="transparent" onMouseEnter={() => onHover(i)} />)}
      </svg>
    </div>
  )
}
const hourLabel = h => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`
export function HourlyCurve({ profile, dayKwh, title, weekend, home = false }) {
  const [hover, setHover] = useState(null)
  useEffect(() => setHover(null), [dayKwh, weekend])
  if (!profile) return null
  const p = profile[weekend ? 'weekend' : 'weekday'] || profile.weekday
  const vals = p.share.map(s => s * dayKwh), hi = p.p75.map(s => s * dayKwh), lo = p.p25.map(s => s * dayKwh)
  const max = Math.max(...hi) * 1.1
  const peak = vals.indexOf(Math.max(...vals))
  const night = vals.slice(0, 6).reduce((a, b) => a + b, 0)
  const H = hover ?? peak
  return (
    <div className="card hourly">
      <div className="sec-head"><h3>{title}</h3><span className="mute small">Typical pattern for this building type</span></div>
      <HourChart vals={vals} lo={lo} hi={hi} max={max} at={H} onHover={setHover} />
      <ul className="sr">{vals.map((v, h) => <li key={h}>{hourLabel(h)}: about {fmt(v, 1)} kWh</li>)}</ul>
      <div className="hourly-facts">
        <span><b>{hourLabel(H)}</b> about {fmt(vals[H], 1)} kWh</span>
        <span>Busiest hour: <b>{hourLabel(peak)}</b></span>
        <span>Midnight to 6 am: <b>{Math.round((night / dayKwh) * 100)}%</b> of the day</span>
      </div>
      <p className="mute small">{home
        ? <>Hourly pattern learned from {fmt(p.buildings)} real Indian homes like this one (eMARC). Shaded: the middle half of those homes.</>
        : <>Hourly pattern learned from {fmt(p.buildings)} real buildings of this type. Shaded: the middle half of those buildings.</>}</p>
    </div>
  )
}
