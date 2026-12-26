import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { BillResult } from '../components/results.jsx'
import { Icon, FormAside } from '../components/ui.jsx'
import { useT } from '../i18n.js'
import SizeField from '../components/Rooms.jsx'
import BillReader, { UnitsWarning } from '../components/BillReader.jsx'

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function lastMonths(n) {          // the previous n whole calendar months
  const now = new Date()
  return { start: iso(new Date(now.getFullYear(), now.getMonth() - n, 1)), end: iso(new Date(now.getFullYear(), now.getMonth(), 0)) }
}
const YESTERDAY = iso(new Date(Date.now() - 864e5))

export default function BillCheck() {
  const t = useT()
  const { meta } = useAuth()
  const [f, setF] = useState({ building: 'home', ac: false, geyser: false, category: '', area: '', units: '', amount: '', ...lastMonths(1), plan: '' })
  const [filled, setFilled] = useState({})          // fields filled from a photo or PDF, marked until edited
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setFilled(x => ({ ...x, [k]: false })) }
  const fromBill = r => {
    const got = { units: r.units != null ? String(r.units) : null, start: r.start, end: r.end, amount: r.amount != null ? String(r.amount) : null }
    setF(s => ({ ...s, ...Object.fromEntries(Object.entries(got).filter(([, v]) => v != null)) }))
    setFilled(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v != null])))
  }
  const mark = k => (filled[k] ? 'from-bill' : undefined)
  const [plans, setPlans] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)
  useEffect(() => { api('/api/forecasts?limit=100').then(d => setPlans(d.items.filter(i => i.kind === 'appliance'))).catch(() => {}) }, [])

  const days = Math.round((new Date(f.end) - new Date(f.start)) / 864e5) + 1
  async function submit(e) {
    e.preventDefault()
    const msg = !(Number(f.units) > 0) ? 'Enter the units (kWh) from your bill.'
      : !(days >= 7 && days <= 92) ? 'The bill period should be 7 to 92 days. Check the two dates.'
        : f.building === 'other' && !f.category ? 'Choose the building type.'
          : f.building === 'other' && !(Number(f.area) >= 10) ? 'Enter the floor area (at least 10 m²).' : ''
    setErr(msg); if (msg) return
    setBusy(true)
    try {
      setResult(await api('/api/bill-check', { method: 'POST', body: {
        building: f.building, units: Number(f.units), start_date: f.start, end_date: f.end, amount: f.amount ? Number(f.amount) : null,
        has_ac: f.ac, has_geyser: f.geyser, category: f.building === 'other' ? f.category : null,
        floor_area_m2: f.building === 'other' ? Number(f.area) : null, plan_id: f.plan ? Number(f.plan) : null } }))
    } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }

  if (result) return <div className="page"><div className="page-head"><button className="btn ghost" onClick={() => setResult(null)}><Icon name="back" /> {t('Check another bill')}</button></div><BillResult r={result} /></div>

  return (
    <form className="page rise" onSubmit={submit} noValidate>
      <div className="page-head"><h1 className="page-title">{t('Is my bill normal?')}</h1>
        <p className="mute">{t('Type in two numbers from your electricity bill, or let us read them from a photo. We compare it with real buildings like yours and suggest what might explain a high bill. It takes about a minute.')}</p></div>

      <div className="with-aside">
      <div className="stack">
      <div className="card step-card">
        <h2><span className="qn">1</span> {t('What is the bill for?')}</h2>
        <div className="choice2" role="radiogroup" aria-label="Building">
          <button type="button" role="radio" aria-checked={f.building === 'home'} className="choice" onClick={() => set('building', 'home')}>
            <Icon name="home" size={24} /><b>{t('A home')}</b><span className="mute">{t('House or flat')}</span></button>
          <button type="button" role="radio" aria-checked={f.building === 'other'} className="choice" onClick={() => set('building', 'other')}>
            <Icon name="building" size={24} /><b>{t('Another building')}</b><span className="mute">{t('Shop, office, school, hostel…')}</span></button>
        </div>
        {f.building === 'home' ? <>
          <p className="q-sub">{t('Which of these does the home have?')} <span className="mute">{t('They change what “normal” is.')}</span></p>
          <div className="checks">
            <label className="check"><input type="checkbox" checked={f.ac} onChange={e => set('ac', e.target.checked)} /><span>{t('An air conditioner (AC)')}</span></label>
            <label className="check"><input type="checkbox" checked={f.geyser} onChange={e => set('geyser', e.target.checked)} /><span>{t('A geyser (water heater)')}</span></label>
          </div>
        </> : <div className="row2">
          <label className="field"><span>{t('Building type')}</span><select value={f.category} onChange={e => set('category', e.target.value)}>
            <option value="">Choose…</option>{(meta?.categories || []).map(c => <option key={c.name} value={c.name}>{c.name}</option>)}</select></label>
        </div>}
        {f.building === 'other' && f.category && <SizeField category={f.category} value={f.size} idPrefix="barea" onChange={sz => setF(s => ({ ...s, size: sz, area: sz.area || '' }))} />}
      </div>

      <div className="card step-card">
        <h2><span className="qn">2</span> {t('What does the bill say?')}</h2>
        <BillReader onUse={fromBill} latest={YESTERDAY} />
        <div className="bill-hint"><Icon name="bill" size={22} />{t.lang === 'hi' ? <span>बिल पर <b>“यूनिट खपत”</b> या <b>“कुल यूनिट”</b> और <b>बिलिंग अवधि</b> (बिल किन तारीख़ों का है) देखें। 1 यूनिट = 1 kWh।</span> : <span>Look for <b>“Units consumed”</b> or <b>“Total units”</b>, and the <b>billing period</b> (the dates the bill covers). One unit is one kWh.</span>}</div>
        <div className="row3 top">
          <label className="field"><span>{t('Units used (kWh)')}</span><input id="units" className={mark('units')} type="number" min="0" step="any" inputMode="decimal" value={f.units} onChange={e => set('units', e.target.value)} placeholder="For example 180" /></label>
          <label className="field"><span>{t('From')}</span><input id="bfrom" className={mark('start')} type="date" value={f.start} max={YESTERDAY} onChange={e => set('start', e.target.value)} /></label>
          <label className="field"><span>{t('To')}</span><input id="bto" className={mark('end')} type="date" value={f.end} max={YESTERDAY} onChange={e => set('end', e.target.value)} /></label>
        </div>
        <UnitsWarning units={f.units} days={days} home={f.building === 'home'} area={f.area} />
        <div className="quick" role="group" aria-label="Quick periods">
          <span className="mute small">{t('Quick:')}</span>
          <button type="button" className="chip" onClick={() => { setF(s => ({ ...s, ...lastMonths(1) })); setFilled(x => ({ ...x, start: false, end: false })) }}>{t('Last month')}</button>
          <button type="button" className="chip" onClick={() => { setF(s => ({ ...s, ...lastMonths(2) })); setFilled(x => ({ ...x, start: false, end: false })) }}>{t('Last 2 months')}</button>
          <span className="mute small">{days > 0 ? `${days} days` : ''}</span>
        </div>
        <label className="field narrow-field"><span>{t('Amount to pay in ₹')} <span className="mute">{t('(optional)')}</span></span><input id="amount" className={mark('amount')} type="number" min="0" step="any" inputMode="decimal" value={f.amount} onChange={e => set('amount', e.target.value)} placeholder="For example 1450" />
          <small>{t('We use it only to show what you pay per unit.')}</small></label>
      </div>

      <div className="card step-card">
        <h2><span className="qn">3</span> {t('Compare with your appliances?')} <span className="mute">{t('(optional)')}</span></h2>
        {plans.length ? <label className="field narrow-field"><span>My appliance list</span><select value={f.plan} onChange={e => set('plan', e.target.value)}>
          <option value="">Don’t compare</option>{plans.map(p => <option key={p.id} value={p.id}>{p.location || p.category}, {new Date(p.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ({Math.round(p.total_kwh / 12)} units a month)</option>)}</select>
          <small>We check how much of the bill your appliances explain, and what might explain the rest.</small></label>
          : <p className="mute">You have no appliance list yet. With one, we can tell you which appliances probably explain the bill. <Link to="/app/appliances">Make one in the appliance planner</Link>, then come back.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <div className="step-nav"><span /><button className="btn primary big" disabled={busy}><Icon name="check" /> {busy ? t('Checking…') : t('Check my bill')}</button></div>
      </div>
      </div>
      <FormAside rows={[
          { label: 'The bill is for', value: f.building === 'home' ? [t('A home'), f.ac && 'AC', f.geyser && t('geyser')].filter(Boolean).join(', ') : f.category ? `${f.category}${Number(f.area) >= 10 ? `, ${fmt(f.area)} m²` : ''}` : '' },
          { label: 'Units used (kWh)', value: Number(f.units) > 0 ? fmt(f.units) : '' },
          { label: 'Bill period', value: days > 0 ? `${days} ${t('days')}` : '' },
          { label: 'Amount to pay in ₹', value: Number(f.amount) > 0 ? `₹${fmt(f.amount)}` : '' },
        ]}
        tip="On most Indian bills, “units consumed” is the number you need. One unit is one kWh."
        gets={['Low, normal or high, for this season', 'What a normal bill would be', 'What probably explains a high bill']} />
      </div>
    </form>
  )
}
