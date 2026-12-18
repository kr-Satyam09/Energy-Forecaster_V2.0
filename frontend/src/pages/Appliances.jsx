import React, { useMemo, useState } from 'react'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { ApplianceResult } from '../components/results.jsx'
import { Icon } from '../components/ui.jsx'

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const SUMMER = [3, 4, 5, 6, 7, 8, 9, 10]
const WINTER = [11, 12, 1, 2]
// Typical ratings only: the label on each appliance gives its exact watts.
const CATALOGUE = [
  ['Cooling', [['Ceiling fan', 75, 10, 7, ALL], ['BLDC ceiling fan', 35, 10, 7, ALL], ['Air cooler', 200, 8, 7, SUMMER],
    ['AC 1 ton', 1100, 8, 7, SUMMER], ['AC 1.5 ton', 1600, 8, 7, SUMMER], ['AC 2 ton', 2100, 8, 7, SUMMER]]],
  ['Lighting', [['LED bulb', 9, 8, 7, ALL], ['LED tube light', 20, 8, 7, ALL], ['Outdoor flood light', 50, 10, 7, ALL]]],
  ['Kitchen', [['Refrigerator (average use)', 60, 24, 7, ALL], ['Shop display fridge (average)', 300, 24, 7, ALL], ['Microwave', 1200, 0.3, 7, ALL],
    ['Induction cooktop', 1800, 1.5, 7, ALL], ['Mixer grinder', 500, 0.3, 7, ALL], ['Water purifier', 40, 2, 7, ALL]]],
  ['Office and study', [['Desktop computer', 120, 8, 6, ALL], ['Laptop', 50, 8, 6, ALL], ['Printer', 50, 1, 6, ALL],
    ['Wi-Fi router', 10, 24, 7, ALL], ['Projector', 250, 3, 6, ALL], ['CCTV system', 60, 24, 7, ALL]]],
  ['Water', [['Water pump 1 HP', 750, 1, 7, ALL], ['Geyser', 2000, 0.5, 7, WINTER]]],
  ['Home and other', [['Television', 100, 4, 7, ALL], ['Washing machine', 500, 1, 3, ALL], ['Iron', 1000, 0.3, 4, ALL], ['Treadmill', 1500, 4, 6, ALL]]],
]
const MONTH = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
let nextId = 1
const make = ([name, watts, hours, days, months]) => ({ id: nextId++, name, watts, qty: 1, hours_per_day: hours, days_per_week: days, months: [...months] })

function kwhYear(a) {   // same maths as the server, for the live preview
  return a.months.reduce((s, m) => s + (Number(a.watts) || 0) * (Number(a.qty) || 0) * (Number(a.hours_per_day) || 0) * new Date(2025, m, 0).getDate() * a.days_per_week / 7 / 1000, 0)
}

function Row({ a, set, remove }) {
  const up = (k, v) => set({ ...a, [k]: v })
  const toggle = m => up('months', a.months.includes(m) ? a.months.filter(x => x !== m) : [...a.months, m].sort((x, y) => x - y))
  return (
    <div className="appl">
      <div className="appl-top">
        <input className="appl-name" aria-label="Appliance name" value={a.name} maxLength={60} onChange={e => up('name', e.target.value)} />
        <span className="mute narrow">{fmt(kwhYear(a))} units a year</span>
        <button type="button" className="iconbtn" aria-label={`Remove ${a.name}`} onClick={remove}>×</button>
      </div>
      <div className="appl-grid">
        <label className="field"><span>Watts each</span><input type="number" min="1" value={a.watts} onChange={e => up('watts', e.target.value)} /></label>
        <label className="field"><span>How many</span><input type="number" min="1" value={a.qty} onChange={e => up('qty', e.target.value)} /></label>
        <label className="field"><span>Hours a day</span><input type="number" min="0" max="24" step="0.1" value={a.hours_per_day} onChange={e => up('hours_per_day', e.target.value)} /></label>
        <label className="field"><span>Days a week</span><select value={a.days_per_week} onChange={e => up('days_per_week', Number(e.target.value))}>{[7, 6, 5, 4, 3, 2, 1].map(d => <option key={d}>{d}</option>)}</select></label>
      </div>
      <div className="appl-months" role="group" aria-label="Months in use">
        {MONTH.map((l, i) => <button type="button" key={i} aria-pressed={a.months.includes(i + 1)} aria-label={new Date(2025, i, 1).toLocaleString('en-IN', { month: 'long' })} onClick={() => toggle(i + 1)}>{l}</button>)}
        <span className="mute small">{a.months.length === 12 ? 'All year' : `${a.months.length} months`}</span>
      </div>
    </div>
  )
}

export default function Appliances() {
  const { meta } = useAuth()
  const [title, setTitle] = useState('')
  const [type, setType] = useState('House')
  const [area, setArea] = useState('')
  const [list, setList] = useState(() => [make(CATALOGUE[0][1][0]), make(CATALOGUE[1][1][0])])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)
  const total = useMemo(() => list.reduce((s, a) => s + kwhYear(a), 0), [list])

  async function submit() {
    setErr('')
    if (!list.length) { setErr('Add at least one appliance.'); return }
    if (list.some(a => !a.name.trim() || !(Number(a.watts) > 0) || !(Number(a.qty) >= 1) || !(Number(a.hours_per_day) >= 0 && Number(a.hours_per_day) <= 24) || !a.months.length))
    { setErr('Check each appliance: a name, watts above 0, at least 1, hours between 0 and 24, and at least one month.'); return }
    setBusy(true)
    try {
      setResult(await api('/api/appliances', { method: 'POST', body: { title, building_type: type, floor_area_m2: area ? Number(area) : null,
        appliances: list.map(({ id, ...a }) => ({ ...a, watts: Number(a.watts), qty: Number(a.qty), hours_per_day: Number(a.hours_per_day) })) } }))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (result) return <div className="page"><div className="page-head"><button className="btn ghost" onClick={() => setResult(null)}><Icon name="back" /> Edit appliances</button></div><ApplianceResult r={result} /></div>

  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">Appliance planner</h1>
        <p className="mute">List what will run in the building and for how long. You get the units for each month and, if you add your rates, the bill. Works for houses, shops, schools, malls and more.</p></div>
      <div className="card step-card">
        <div className="row3">
          <label className="field"><span>Name this plan <span className="mute">(optional)</span></span><input value={title} maxLength={80} onChange={e => setTitle(e.target.value)} placeholder="For example: New café" /></label>
          <label className="field"><span>Building type</span><select value={type} onChange={e => setType(e.target.value)}>
            {(meta?.appliance_building_types || ['House']).map(t => <option key={t}>{t}</option>)}</select></label>
          <label className="field"><span>Floor area (m²) <span className="mute">(optional)</span></span><input type="number" min="10" value={area} onChange={e => setArea(e.target.value)} />
            <small>Add it to compare your plan with similar real buildings.</small></label>
        </div>
      </div>
      <div className="appl-list">
        {list.map(a => <Row key={a.id} a={a} set={n => setList(l => l.map(x => (x.id === a.id ? n : x)))} remove={() => setList(l => l.filter(x => x.id !== a.id))} />)}
      </div>
      <div className="card">
        <button type="button" className="btn quiet" onClick={() => setOpen(o => !o)} aria-expanded={open}>+ Add an appliance</button>
        {open && <div className="catalogue">
          {CATALOGUE.map(([group, items]) => (
            <div key={group}><h3>{group}</h3><div className="chips">{items.map(it => (
              <button type="button" key={it[0]} className="chip" onClick={() => setList(l => [...l, make(it)])}>{it[0]} <span className="mute">{fmt(it[1])} W</span></button>))}</div></div>))}
          <div><h3>Something else</h3><div className="chips"><button type="button" className="chip" onClick={() => setList(l => [...l, make(['My appliance', 100, 1, 7, ALL])])}>Custom appliance</button></div></div>
          <p className="mute small">Watts shown are typical ratings. The label on your appliance gives the exact figure. Inverter ACs and fridges often use less than their rating, because they cycle on and off.</p>
        </div>}
      </div>
      <div className="appl-foot card">
        <div><span className="mute">Running total</span><b>{fmt(total)} units a year</b><span className="mute">about {fmt(total / 12)} a month</span></div>
        <button className="btn primary big" onClick={submit} disabled={busy}><Icon name="plug" /> {busy ? 'Working…' : 'See the full estimate'}</button>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  )
}
