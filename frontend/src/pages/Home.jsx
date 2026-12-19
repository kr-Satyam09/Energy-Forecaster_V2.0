import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Avatar, Icon, Skeleton } from '../components/ui.jsx'
import Watt from '../components/Watt.jsx'
import { HistoryRow } from './History.jsx'
import { TourButton } from './Landing.jsx'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const iso = d => d.toISOString().slice(0, 10)
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d) }
const DEHRADUN = { lat: 30.3165, lon: 78.0322, label: 'Dehradun, Uttarakhand, India' }
const JAIPUR = { lat: 26.9124, lon: 75.7873, label: 'Jaipur, Rajasthan, India' }
// Each example runs the real model with live weather, exactly as if you had filled in the form.
const EXAMPLES = [
  { key: 'bill', icon: 'bolt', title: 'Forecast an office, with its bill', text: '2,500 m² office in Dehradun, next 7 days, calibrated to a 30-day bill.',
    run: () => api('/api/forecast', { method: 'POST', body: { category: 'Office', floor_area_m2: 2500, location: DEHRADUN, days: 7,
      bill: { kwh: 31000, start_date: daysAgo(31), end_date: daysAgo(2) } } }) },
  { key: 'check', icon: 'check', title: 'Check a forecast against the meter', text: 'A forecast for last week. Type what a meter read and see how close it was.',
    run: () => api('/api/forecast', { method: 'POST', body: { category: 'Office', floor_area_m2: 2500, location: DEHRADUN, days: 7, start_date: daysAgo(8),
      bill: { kwh: 31000, start_date: daysAgo(40), end_date: daysAgo(10) } } }) },
  { key: 'plan', icon: 'plan', title: 'Plan a new school', text: '4,000 m² school in Jaipur: a yearly estimate, month by month.',
    run: () => api('/api/plan', { method: 'POST', body: { category: 'Education', floor_area_m2: 4000, location: JAIPUR } }) },
  { key: 'home', icon: 'plug', title: 'A 2BHK home’s appliances', text: 'ACs, fridge, geyser and more, with which star rating saves more.', to: '/app/appliances' },
]

// The four tools, in plain words: what you get and what you need.
const TASKS = [
  { to: '/app/forecast', icon: 'bolt', tone: 'amber', title: 'See the next days’ electricity use', text: 'For a building already in use: units for each day, the busiest day, and the cost.', need: 'building type, size and city. A bill makes it much closer.' },
  { to: '/app/bill', icon: 'bill', tone: 'amber', title: 'Check if my bill is normal', text: 'Compare your bill with real homes or buildings like yours.', need: 'the units and dates printed on the bill.' },
  { to: '/app/plan', icon: 'plan', tone: 'cyan', title: 'Estimate a new building’s yearly use', text: 'For a building you’re planning: units for each month of a year.', need: 'building type, size and city.' },
  { to: '/app/appliances', icon: 'plug', tone: 'cyan', title: 'Work it out from my appliances', text: 'Pick ACs, fans, a fridge and more. See which star rating saves more.', need: 'what will run, and for how long.' },
]

// "Not sure where to start?": two questions, then one suggestion.
function Chooser() {
  const [a, setA] = useState(null)
  const [b, setB] = useState(null)
  const pick = a === 'built' ? (b === 'bill' ? TASKS[1] : b === 'next' ? TASKS[0] : null) : a === 'planned' ? (b === 'yes' ? TASKS[3] : b === 'no' ? TASKS[2] : null) : null
  return (
    <details className="chooser card">
      <summary><Icon name="help" size={20} /> Not sure which one? Answer two questions</summary>
      <div className="ch-body">
        <p className="ch-q">Is the building already in use?</p>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={a === 'built'} onClick={() => { setA('built'); setB(null) }}>Yes, it’s in use</button>
          <button type="button" className="chip" aria-pressed={a === 'planned'} onClick={() => { setA('planned'); setB(null) }}>No, I’m planning it</button>
        </div>
        {a === 'built' && <><p className="ch-q">What do you want to know?</p><div className="chips">
          <button type="button" className="chip" aria-pressed={b === 'bill'} onClick={() => setB('bill')}>Whether my bill is normal</button>
          <button type="button" className="chip" aria-pressed={b === 'next'} onClick={() => setB('next')}>How much it will use in the coming days</button></div></>}
        {a === 'planned' && <><p className="ch-q">Do you know which appliances it will have?</p><div className="chips">
          <button type="button" className="chip" aria-pressed={b === 'yes'} onClick={() => setB('yes')}>Yes, roughly</button>
          <button type="button" className="chip" aria-pressed={b === 'no'} onClick={() => setB('no')}>Not yet</button></div></>}
        {pick && <Link to={pick.to} className="ch-pick"><Icon name={pick.icon} size={20} /><span>Try <b>{pick.title.toLowerCase()}</b></span><Icon name="next" size={18} /></Link>}
      </div>
    </details>
  )
}

function DemoExamples() {
  const nav = useNavigate()
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState('')
  const go = async ex => {
    if (ex.to) { nav(ex.to, { state: { example: 'home' } }); return }
    setBusy(ex.key); setErr('')
    try { const r = await ex.run(); nav(`/app/history/${r.forecast_id}`) } catch (e) { setErr(e.message); setBusy(null) }
  }
  return (
    <section className="card demo-ex">
      <div className="sec-head"><h2>Try an example</h2><span className="mute small">One click, real model, live weather</span></div>
      <div className="demo-grid">{EXAMPLES.map(ex => (
        <button type="button" key={ex.key} className="demo-card" onClick={() => go(ex)} disabled={!!busy}>
          <span className="mode-ic sm amber"><Icon name={ex.icon} size={18} /></span>
          <b>{busy === ex.key ? 'Working…' : ex.title}</b><span className="mute small">{ex.text}</span>
        </button>))}</div>
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  )
}

export default function Home() {
  const { user } = useAuth()
  const [recent, setRecent] = useState(null)
  useEffect(() => { api('/api/forecasts?limit=4').then(setRecent).catch(() => setRecent({ total: 0, items: [] })) }, [])
  const name = user.display_name || user.email.split('@')[0]
  return (
    <div className="page rise">
      <div className="hello">
        <span className="hello-av"><Avatar user={user} size={56} /></span>
        <div><p className="mute">{greeting()},</p><h1 className="page-title">{name}</h1></div>
        <TourButton className="btn ghost sm hello-tour">How it works</TourButton>
      </div>
      {user.is_demo && <DemoExamples />}
      {recent?.ready_to_check > 0 && <Link className="notice check-nudge" to="/app/history?show=check">
        <Icon name="check" size={18} /><span><b>{recent.ready_to_check === 1 ? '1 forecast is' : `${recent.ready_to_check} forecasts are`} ready to check.</b> Enter what your meter read and see how close the forecast was.</span></Link>}
      <section className="tasks-wrap">
        <div className="sec-head"><h2>What would you like to do?</h2><span className="mute small">Each takes about a minute</span></div>
        <div className="tasks">{TASKS.map(t => (
          <Link key={t.to} to={t.to} className={'task ' + t.tone}>
            <span className={'mode-ic ' + t.tone}><Icon name={t.icon} size={24} /></span>
            <span className="task-text"><b>{t.title}</b><span className="mute">{t.text}</span><small><Icon name="check" size={14} /> You’ll need: {t.need}</small></span>
            <Icon name="next" size={20} />
          </Link>))}</div>
        <Chooser />
      </section>
      <section className="recent">
        <div className="sec-head"><h2>Recent</h2>{recent?.total > 0 && <Link to="/app/history">See all {fmt(recent.total)}</Link>}</div>
        {recent === null ? <Skeleton rows={2} /> : recent.items.length === 0 ? (
          <div className="empty card"><Watt mood="idle" size={64} /><div><h3>No forecasts yet</h3><p className="mute">Your forecasts and plans will appear here, so you can come back to them any time.</p></div></div>
        ) : <div className="hist">{recent.items.map(it => <HistoryRow key={it.id} it={it} />)}</div>}
      </section>
      <div className="notice info tip"><Icon name="info" size={18} /><span>Tip: on most electricity bills, “units consumed” means kWh. One unit is one kWh.</span></div>
    </div>
  )
}
