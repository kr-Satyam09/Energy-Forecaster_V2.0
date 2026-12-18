import React, { useEffect, useState } from 'react'
import { fmt } from '../api.js'
import { DEFAULT_TARIFF, loadTariff, periodBill, rupees, saveTariff, tariffReady, yearBills } from '../tariff.js'
import { Icon } from './ui.jsx'

/* ---------- tariff entry (remembered on this device) ---------- */
function TariffForm({ t, set }) {
  const up = (k, v) => set({ ...t, [k]: v })
  const upSlab = (i, k, v) => set({ ...t, slabs: t.slabs.map((s, j) => (j === i ? { ...s, [k]: v } : s)) })
  return (
    <div className="tariff">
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

/* kind: 'period' (units over `days`, with optional low/high), or 'year' (12 monthly units) */
export function BillPanel({ kind, units, days, low, high, monthly }) {
  const [t, setT] = useState(loadTariff)
  const [open, setOpen] = useState(tariffReady(loadTariff()))
  const set = n => { setT(n); saveTariff(n) }
  const ready = tariffReady(t)
  let summary = null
  if (ready && kind === 'period') {
    const b = periodBill(units, days, t)
    summary = (
      <div className="bill-out">
        <div className="bill-big"><span className="mute">Estimated bill for these {days} days</span><b>{rupees(b.total)}</b>
          {low != null && <em className="mute">Likely {rupees(periodBill(low, days, t).total)} to {rupees(periodBill(high, days, t).total)}</em>}</div>
        <div className="bill-split narrow"><span>Energy {rupees(b.energy)}</span><span>Fixed {rupees(b.fixed)}</span><span>Tax {rupees(b.tax)}</span></div>
        <p className="mute small">For a full month at this rate: about {rupees(periodBill(units / days * 30.44, 30.44, t).total)}.</p>
      </div>)
  } else if (ready && kind === 'year') {
    const y = yearBills(monthly, t)
    const maxM = Math.max(...y.months.map(m => m.total), 1)
    const M = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
    summary = (
      <div className="bill-out">
        <div className="bill-big"><span className="mute">Estimated bills for a year</span><b>{rupees(y.total)}</b><em className="mute">about {rupees(y.total / 12)} a month on average</em></div>
        <div className="bill-months" aria-label="Bill per month">{y.months.map((m, i) => (
          <div key={i} title={`${rupees(m.total)}`}><i style={{ height: `${(m.total / maxM) * 100}%` }} /><span>{M[i]}</span></div>))}</div>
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
const hourLabel = h => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`
export function HourlyCurve({ profile, dayKwh, title, weekend }) {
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
      <div className="hbars24" role="img" aria-label={`Busiest hour ${hourLabel(peak)}, about ${fmt(vals[peak])} kWh`}>
        {vals.map((v, h) => (
          <div key={h} className={'hb' + (h === H ? ' on' : '')} onMouseEnter={() => setHover(h)} onFocus={() => setHover(h)} tabIndex={0}
            aria-label={`${hourLabel(h)}: about ${fmt(v, 1)} kWh`}>
            <i className="hband" style={{ bottom: `${(lo[h] / max) * 100}%`, height: `${((hi[h] - lo[h]) / max) * 100}%` }} />
            <i className="val" style={{ height: `${(v / max) * 100}%`, animationDelay: `${h * 0.02}s` }} />
            {h % 3 === 0 && <span>{h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`}</span>}
          </div>))}
      </div>
      <div className="hourly-facts">
        <span><b>{hourLabel(H)}</b> about {fmt(vals[H], 1)} kWh</span>
        <span>Busiest hour: <b>{hourLabel(peak)}</b></span>
        <span>Midnight to 6 am: <b>{Math.round((night / dayKwh) * 100)}%</b> of the day</span>
      </div>
      <p className="mute small">Hourly pattern learned from {fmt(p.buildings)} real buildings of this type. Shaded: the middle half of those buildings.</p>
    </div>
  )
}
