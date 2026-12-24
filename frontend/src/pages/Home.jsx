import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Avatar, Icon, Skeleton } from '../components/ui.jsx'
import Watt from '../components/Watt.jsx'
import { HistoryRow } from './History.jsx'
import { TourButton } from './Landing.jsx'
import { useT } from '../i18n.js'
import { Appls, FlowArea, Gauge, Months } from '../components/LandingShow.jsx'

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
const EXAMPLE_WEEK = [980, 1040, 1010, 1120, 1060, 700, 620].map(kwh => ({ kwh }))
const TASKS = [
  { to: '/app/forecast', pic: <FlowArea days={EXAMPLE_WEEK} />, icon: 'bolt', tone: 'amber', title: 'See the next days’ electricity use', text: 'For a building already in use: units for each day, the busiest day, and the cost.', need: 'building type, size and city. A bill makes it much closer.' },
  { to: '/app/bill', pic: <Gauge />, icon: 'bill', tone: 'amber', title: 'Check if my bill is normal', text: 'Compare your bill with real homes or buildings like yours.', need: 'the units and dates printed on the bill.' },
  { to: '/app/plan', pic: <Months />, icon: 'plan', tone: 'cyan', title: 'Estimate a new building’s yearly use', text: 'For a building you’re planning: units for each month of a year.', need: 'building type, size and city.' },
  { to: '/app/appliances', pic: <Appls />, icon: 'plug', tone: 'cyan', title: 'Work it out from my appliances', text: 'Pick ACs, fans, a fridge and more. See which star rating saves more.', need: 'what will run, and for how long.' },
]

// "Not sure where to start?": two questions, then one suggestion.
function Chooser() {
  const t = useT()
  const [a, setA] = useState(null)
  const [b, setB] = useState(null)
  const pick = a === 'built' ? (b === 'bill' ? TASKS[1] : b === 'next' ? TASKS[0] : null) : a === 'planned' ? (b === 'yes' ? TASKS[3] : b === 'no' ? TASKS[2] : null) : null
  return (
    <details className="chooser card">
      <summary><Icon name="help" size={20} /> {t('Not sure which one? Answer two questions')}</summary>
      <div className="ch-body">
        <p className="ch-q">{t('Is the building already in use?')}</p>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={a === 'built'} onClick={() => { setA('built'); setB(null) }}>{t('Yes, it’s in use')}</button>
          <button type="button" className="chip" aria-pressed={a === 'planned'} onClick={() => { setA('planned'); setB(null) }}>{t('No, I’m planning it')}</button>
        </div>
        {a === 'built' && <><p className="ch-q">{t('What do you want to know?')}</p><div className="chips">
          <button type="button" className="chip" aria-pressed={b === 'bill'} onClick={() => setB('bill')}>{t('Whether my bill is normal')}</button>
          <button type="button" className="chip" aria-pressed={b === 'next'} onClick={() => setB('next')}>{t('How much it will use in the coming days')}</button></div></>}
        {a === 'planned' && <><p className="ch-q">{t('Do you know which appliances it will have?')}</p><div className="chips">
          <button type="button" className="chip" aria-pressed={b === 'yes'} onClick={() => setB('yes')}>{t('Yes, roughly')}</button>
          <button type="button" className="chip" aria-pressed={b === 'no'} onClick={() => setB('no')}>{t('Not yet')}</button></div></>}
        {pick && <Link to={pick.to} className="ch-pick"><Icon name={pick.icon} size={20} /><span>{t('Try this')}: <b>{t(pick.title)}</b></span><Icon name="next" size={18} /></Link>}
      </div>
    </details>
  )
}

function DemoExamples() {
  const t = useT()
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
      <div className="sec-head"><h2>{t('Try an example')}</h2><span className="mute small">{t('One click, real model, live weather')}</span></div>
      <div className="demo-grid">{EXAMPLES.map(ex => (
        <button type="button" key={ex.key} className="demo-card" onClick={() => go(ex)} disabled={!!busy}>
          <span className="mode-ic sm amber"><Icon name={ex.icon} size={18} /></span>
          <b>{busy === ex.key ? 'Working…' : ex.title}</b><span className="mute small">{ex.text}</span>
        </button>))}</div>
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  )
}

// The first time Home opens after signing in (once per browser tab), it plays a short welcome:
// Watt cheers and says hello, the name is underlined, the task cards come in one by one.
// Calm mode and "reduce motion" switch all of it off (see styles.css).
const WELCOME_KEY = 'ef-welcomed'
function useWelcome() {
  const [on] = useState(() => {
    try { if (sessionStorage.getItem(WELCOME_KEY)) return false; sessionStorage.setItem(WELCOME_KEY, '1'); return true } catch { return false }
  })
  return on
}
function WelcomeWatt() {
  const t = useT()
  const [mood, setMood] = useState('cheer')
  const [say, setSay] = useState(true)
  useEffect(() => {
    const a = setTimeout(() => setMood('happy'), 1800)
    const b = setTimeout(() => setSay(false), 4200)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [])
  return (
    <span className="hello-watt" aria-hidden="true">
      <Watt mood={mood} size={58} />
      {say && <span className="watt-say good hello-say">{t('Hello! Pick a task to start.')}</span>}
    </span>
  )
}

export default function Home() {
  const t = useT()
  const { user } = useAuth()
  const [recent, setRecent] = useState(null)
  useEffect(() => { api('/api/forecasts?limit=4').then(setRecent).catch(() => setRecent({ total: 0, items: [] })) }, [])
  const name = user.display_name || user.email.split('@')[0]
  const welcome = useWelcome()
  return (
    <div className={'page ' + (welcome ? 'welcome' : 'rise')}>
      <div className="hello">
        <span className="hello-av"><Avatar user={user} size={56} /></span>
        <div className="hello-name"><p className="mute">{t(greeting())},</p><h1 className="page-title">{name}</h1>
          {welcome && <svg className="hello-line" viewBox="0 0 220 10" preserveAspectRatio="none" aria-hidden="true"><path className="draw" pathLength="1" d="M2 6 C 40 2, 70 9, 110 5 S 180 2, 218 6" /></svg>}</div>
        {welcome && <WelcomeWatt />}
        <TourButton className="btn ghost sm hello-tour">{t('How it works')}</TourButton>
        <span className="hello-wire" aria-hidden="true"><i /></span>
      </div>
      {user.is_demo && <DemoExamples />}
      {recent?.ready_to_check > 0 && <Link className="notice check-nudge" to="/app/history?show=check">
        <Icon name="check" size={18} /><span><b>{recent.ready_to_check === 1 ? '1 forecast is' : `${recent.ready_to_check} forecasts are`} ready to check.</b> Enter what your meter read and see how close the forecast was.</span></Link>}
      <section className="tasks-wrap">
        <div className="sec-head"><h2>{t('What would you like to do?')}</h2><span className="mute small">{t('Each takes about a minute')}</span></div>
        <div className="tasks">{TASKS.map(k => (
          <Link key={k.to} to={k.to} className={'task ' + k.tone}>
            <span className={'mode-ic ' + k.tone}><Icon name={k.icon} size={24} /></span>
            <span className="task-text"><b>{t(k.title)}</b><span className="mute">{t(k.text)}</span><small><Icon name="check" size={14} /> {t('You’ll need:')} {t(k.need)}</small></span>
            <span className="task-pic" aria-hidden="true">{k.pic}</span>
            <Icon name="next" size={20} />
          </Link>))}</div>
        <Chooser />
      </section>
      <section className="recent">
        <div className="sec-head"><h2>{t('Recent')}</h2>{recent?.total > 0 && <Link to="/app/history">{t('See all')} {fmt(recent.total)}</Link>}</div>
        {recent === null ? <Skeleton rows={2} /> : recent.items.length === 0 ? (
          <div className="empty card"><Watt mood="idle" size={64} /><div><h3>{t('No forecasts yet')}</h3><p className="mute">{t('Your forecasts and plans will appear here, so you can come back to them any time.')}</p></div></div>
        ) : <div className="hist">{recent.items.map(it => <HistoryRow key={it.id} it={it} />)}</div>}
      </section>
      <div className="notice info tip"><Icon name="info" size={18} /><span>{t('Tip: on most electricity bills, “units consumed” means kWh. One unit is one kWh.')}</span></div>
    </div>
  )
}
