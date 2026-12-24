import React, { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { ApplianceResult } from '../components/results.jsx'
import { AreaField, Icon, Skeleton } from '../components/ui.jsx'
import { ROOMSETS, roomsArea } from '../components/Rooms.jsx'
import { useT } from '../i18n.js'

/*
 People choose appliances the way they would in a shop: an AC's size and star rating,
 a fridge's litres. The units for each choice come from the server's catalogue (BEE
 star-label data), so this page never asks for watts, except for lights.
*/
const MONTH = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const USE = {
  hour: { label: 'Hours a day', max: 24, step: 0.5 },
  bath: { label: 'Baths a day', max: 30, step: 1 },
  wash_week: { label: 'Washes a week', max: 50, step: 1 },
}
let catalogueCache = null
let nextId = 1

const keyOf = (k, choice) => k.options.map(o => choice[o.key]).join('|')
const shown = (k, o, choice) => !k.only_for?.[o.key] || choice.type === k.only_for[o.key]
const starKey = k => k.options.find(o => o.key === 'star')

function make(k) {
  const choice = Object.fromEntries(k.options.map(o => [o.key, o.values[0].value]))
  return { id: nextId++, kind: k.kind, name: k.watts ? (k.kind === 'light' ? 'LED lights' : '') : k.name, choice, watts: k.watts ?? null,
    qty: k.kind === 'light' ? 6 : 1, use: k.unit === 'always' ? 0 : (k.uses ?? k.hours), days_per_week: 7, months: [...k.months] }
}

function perUse(k, a) { return k.rates ? (k.rates[keyOf(k, a.choice)] ?? 0) : (Number(a.watts) || 0) / 1000 }

function kwhYear(k, a, rate = perUse(k, a)) {   // same maths as the server, for the live preview
  const qty = Number(a.qty) || 0, use = Number(a.use) || 0
  return a.months.reduce((s, m) => {
    const days = new Date(2025, m, 0).getDate()
    if (k.unit === 'always') return s + rate * days * qty
    if (k.unit === 'wash_week') return s + rate * use * days / 7 * qty
    return s + rate * use * days * a.days_per_week / 7 * qty
  }, 0)
}

function Row({ k, a, set, remove }) {
  const up = (f, v) => set({ ...a, [f]: v })
  const toggle = m => up('months', a.months.includes(m) ? a.months.filter(x => x !== m) : [...a.months, m].sort((x, y) => x - y))
  const units = kwhYear(k, a)
  const sk = starKey(k)
  let hint = null
  if (sk && shown(k, sk, a.choice) && units > 0) {
    const best = sk.values[0].value
    if (a.choice.star !== best) {
      const saved = units - kwhYear(k, a, k.rates[keyOf(k, { ...a.choice, star: best })])
      hint = <p className="appl-hint"><Icon name="bolt" size={15} /> A {best} star model would use about {fmt(saved)} fewer units a year.</p>
    } else hint = <p className="appl-hint good"><Icon name="check" size={15} /> The most efficient star rating.</p>
  }
  const u = USE[k.unit]
  return (
    <div className="appl">
      <div className="appl-top">
        {k.watts ? <input className="appl-name" aria-label="Name" value={a.name} maxLength={60} placeholder={k.kind === 'light' ? 'LED lights' : 'What is it?'} onChange={e => up('name', e.target.value)} />
          : <b className="appl-title">{k.name}</b>}
        <span className="mute narrow">{fmt(units)} units a year</span>
        <button type="button" className="iconbtn" aria-label={`Remove ${a.name || k.name}`} onClick={remove}>×</button>
      </div>
      <div className="appl-grid">
        {k.options.filter(o => shown(k, o, a.choice)).map(o => (
          <label key={o.key} className="field"><span>{o.label}</span>
            <select value={a.choice[o.key]} onChange={e => up('choice', { ...a.choice, [o.key]: e.target.value })}>
              {o.values.map(v => <option key={v.value} value={v.value}>{v.text}</option>)}</select></label>))}
        {k.watts && <label className="field"><span>{k.kind === 'light' ? 'Watts each (on the box)' : 'Watts each'}</span>
          <input type="number" min="1" value={a.watts ?? ''} onChange={e => up('watts', e.target.value)} /></label>}
        <label className="field"><span>How many</span><input type="number" min="1" value={a.qty} onChange={e => up('qty', e.target.value)} /></label>
        {u && <label className="field"><span>{u.label}</span><input type="number" min="0" max={u.max} step={u.step} value={a.use} onChange={e => up('use', e.target.value)} /></label>}
        {(k.unit === 'hour' || k.unit === 'bath') && <label className="field"><span>Days a week</span><select value={a.days_per_week} onChange={e => up('days_per_week', Number(e.target.value))}>{[7, 6, 5, 4, 3, 2, 1].map(d => <option key={d}>{d}</option>)}</select></label>}
        {k.unit === 'always' && <p className="mute small appl-note">Runs all day, every day. The star label’s yearly units already include that.</p>}
      </div>
      {hint}
      <div className="appl-months" role="group" aria-label="Months in use">
        {MONTH.map((l, i) => <button type="button" key={i} aria-pressed={a.months.includes(i + 1)} aria-label={new Date(2025, i, 1).toLocaleString('en-IN', { month: 'long' })} onClick={() => toggle(i + 1)}>{l}</button>)}
        <span className="mute small">{a.months.length === 12 ? 'All year' : `${a.months.length} months`}</span>
      </div>
    </div>
  )
}

// The demo's "2BHK home" example: a typical list to start from (every value can be changed).
function exampleHome(kinds) {
  const with_ = (k, patch) => { const a = make(kinds[k]); return { ...a, ...patch, choice: { ...a.choice, ...(patch.choice || {}) } } }
  return [
    with_('fan', { qty: 3 }), with_('light', { qty: 10 }),
    with_('ac', { choice: { star: '3' }, use: 6 }),
    with_('fridge', { choice: { star: '3' } }), with_('tv', {}), with_('washer', {}),
    with_('geyser', { choice: { star: '4' } }), with_('router', {}), with_('laptop', { use: 4 }),
  ]
}

/* "Start from my rooms": count the rooms and the big appliances; we write the list.
   Fans and lights follow the rooms; everything stays editable afterwards. */
const HOME_KIT = [['ac', 'Air conditioners'], ['cooler', 'Air coolers'], ['geyser', 'Geysers'], ['tv', 'Televisions'], ['fridge', 'Refrigerators'], ['washer', 'Washing machines']]
function fromRooms(kinds, r) {
  const lived = (r.bed || 0) + (r.hall || 0) + (r.dining || 0) + (r.study || 0)
  const want = [
    ['fan', lived], ['light', 2 * lived + (r.kitchen || 0) + (r.bath || 0)],
    ...HOME_KIT.map(([k]) => [k, r[k] || 0]),
    ['mixer', r.kitchen ? 1 : 0], ['iron', 1], ['router', 1],
  ]
  return want.filter(([k, n]) => n > 0 && kinds[k]).map(([k, n]) => ({ ...make(kinds[k]), qty: n }))
}
function RoomStart({ kinds, onMake }) {
  const t = useT()
  const [r, setR] = useState({ ...ROOMSETS.home.start, ac: 0, cooler: 1, geyser: 1, tv: 1, fridge: 1, washer: 1 })
  const rows = [...ROOMSETS.home.rooms.map(([id, label]) => [id, label]), ...HOME_KIT]
  return (
    <details className="card room-start">
      <summary><Icon name="home" /> <b>{t('Start from my home’s rooms')}</b> <span className="mute">{t('Count the rooms and the big appliances; we write the list for you.')}</span></summary>
      <div className="rooms">
        {rows.map(([id, label]) => (
          <div className="room-row" key={id}>
            <span className="room-name"><b>{t(label)}</b></span>
            <span className="counter">
              <button type="button" onClick={() => setR(x => ({ ...x, [id]: Math.max(0, (x[id] || 0) - 1) }))} disabled={!r[id]} aria-label={`${t('Fewer')}: ${t(label)}`}>−</button>
              <input id={`hk-${id}`} type="number" min="0" max="50" value={r[id] || 0} aria-label={t(label)} onChange={e => setR(x => ({ ...x, [id]: Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))) }))} />
              <button type="button" onClick={() => setR(x => ({ ...x, [id]: Math.min(50, (x[id] || 0) + 1) }))} aria-label={`${t('More')}: ${t(label)}`}>+</button>
            </span>
          </div>))}
      </div>
      <div className="step-nav"><span className="mute small">{t('About')} {fmt(roomsArea('home', r))} m²</span>
        <button type="button" className="btn primary" onClick={() => onMake(fromRooms(kinds, r), roomsArea('home', r))}>{t('Make my appliance list')}</button></div>
    </details>
  )
}

export default function Appliances() {
  const { meta } = useAuth()
  const loc = useLocation()
  const [cat, setCat] = useState(catalogueCache)
  const [title, setTitle] = useState('')
  const [type, setType] = useState('House')
  const [area, setArea] = useState('')
  const [list, setList] = useState(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (cat) return
    api('/api/appliances/catalogue').then(c => { catalogueCache = c; setCat(c) }).catch(e => setErr(e.message))
  }, [cat])
  const kinds = useMemo(() => Object.fromEntries((cat?.kinds || []).map(k => [k.kind, k])), [cat])
  const groups = useMemo(() => {
    const g = new Map()
    for (const k of cat?.kinds || []) { if (!g.has(k.group)) g.set(k.group, []); g.get(k.group).push(k) }
    return [...g]
  }, [cat])
  useEffect(() => {
    if (!cat || list) return
    if (loc.state?.example === 'home') { setList(exampleHome(kinds)); setTitle('2BHK home (example)') }
    else setList([make(kinds.fan), make(kinds.light)])
  }, [cat, kinds, list, loc.state])
  const total = useMemo(() => (list || []).reduce((s, a) => s + kwhYear(kinds[a.kind], a), 0), [list, kinds])

  async function submit() {
    setErr('')
    if (!list.length) { setErr('Add at least one appliance.'); return }
    const bad = list.find(a => {
      const k = kinds[a.kind], u = USE[k.unit]
      return !(Number(a.qty) >= 1) || !a.months.length || (k.watts && !(Number(a.watts) > 0)) || (u && !(Number(a.use) >= 0 && Number(a.use) <= u.max))
    })
    if (bad) { setErr(`Check “${bad.name || kinds[bad.kind].name}”: at least 1, a sensible amount of use, at least one month${kinds[bad.kind].watts ? ', and watts above 0' : ''}.`); return }
    setBusy(true)
    try {
      setResult(await api('/api/appliances', { method: 'POST', body: { title, building_type: type, floor_area_m2: area ? Math.round(Number(area) * 10) / 10 : null,
        appliances: list.map(({ id, watts, ...a }) => ({ ...a, qty: Number(a.qty), use: Number(a.use) || 0, ...(kinds[a.kind].watts ? { watts: Number(watts) } : {}) })) } }))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (result) return <div className="page"><div className="page-head"><button className="btn ghost" onClick={() => setResult(null)}><Icon name="back" /> Edit appliances</button></div><ApplianceResult r={result} /></div>

  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">Appliance planner</h1>
        <p className="mute">Pick what will run in the building, the way you would in a shop: the size and the star rating. You get the units for each month, which star rating saves more, and the bill if you add your rates. Works for houses, shops, schools, malls and more.</p></div>
      <div className="card step-card">
        <div className="row3">
          <label className="field"><span>Name this plan <span className="mute">(optional)</span></span><input value={title} maxLength={80} onChange={e => setTitle(e.target.value)} placeholder="For example: New café" /></label>
          <label className="field"><span>Building type</span><select value={type} onChange={e => setType(e.target.value)}>
            {(meta?.appliance_building_types || ['House']).map(t => <option key={t}>{t}</option>)}</select></label>
          <AreaField id="aarea" label="Floor area (optional)" value={area} onChange={setArea} hint="Add it to compare your plan with similar real buildings." />
        </div>
      </div>
      {list && type === 'House' && <RoomStart kinds={kinds} onMake={(l, a) => { setList(l); setArea(String(Math.round(a))) }} />}
      {!list ? (err ? null : <Skeleton rows={2} height="9rem" />) : <>
        <div className="appl-list">
          {list.map(a => <Row key={a.id} k={kinds[a.kind]} a={a} set={n => setList(l => l.map(x => (x.id === a.id ? n : x)))} remove={() => setList(l => l.filter(x => x.id !== a.id))} />)}
        </div>
        <div className="card">
          <button type="button" className="btn quiet" onClick={() => setOpen(o => !o)} aria-expanded={open}>+ Add an appliance</button>
          {open && <div className="catalogue">
            {groups.map(([g, items]) => (
              <div key={g}><h3>{g}</h3><div className="chips">{items.map(k => (
                <button type="button" key={k.kind} className="chip" onClick={() => setList(l => [...l, make(k)])}>{k.kind === 'custom' ? 'Something else (I know the watts)' : k.name}</button>))}</div></div>))}
            <p className="mute small">Air conditioners, fridges and geysers use the BEE star-label bands, so you only choose the size and stars. Before you buy, BEE’s free Star Label app shows any model’s exact label.</p>
          </div>}
        </div>
        <div className="appl-foot card">
          <div><span className="mute">Running total</span><b>{fmt(total)} units a year</b><span className="mute">about {fmt(total / 12)} a month</span></div>
          <button className="btn primary big" onClick={submit} disabled={busy}><Icon name="plug" /> {busy ? 'Working…' : 'See the full estimate'}</button>
        </div>
      </>}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  )
}
