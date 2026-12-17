import React, { useEffect, useState } from 'react'
import { api, fmt } from '../api.js'
import FlowMap from './FlowMap.jsx'
import { CountUp, DailyChart, Icon, MonthBars, Notices } from './ui.jsx'

/* ---------- building type picker ---------- */
export function CategoryPicker({ categories, value, onChange }) {
  return (
    <div className="cats" role="radiogroup" aria-label="Building type">
      {categories.map(c => (
        <button type="button" key={c.name} role="radio" aria-checked={value === c.name} className="cat" onClick={() => onChange(c.name)}>
          <b>{c.name}</b>
          <span className="mute">{c.description}</span>
          {c.confidence === 'low' && <span className="badge">Less certain</span>}
        </button>
      ))}
    </div>
  )
}

/* ---------- the "working on it" moment: the node map lights up step by step ---------- */
export function Computing({ inputs, bill, steps, done }) {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    const t1 = setTimeout(() => setStage(1), 700), t2 = setTimeout(() => setStage(2), 1500)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])
  useEffect(() => {                       // let "ready" show for a moment before the result
    if (stage !== 2 || !done) return
    const t = setTimeout(done, 700)
    return () => clearTimeout(t)
  }, [stage, done])
  return (
    <div className="computing card rise" role="status" aria-live="polite">
      <h2>{steps[stage]}</h2>
      <FlowMap inputs={inputs} bill={bill} stage={stage}
        level={bill ? { title: 'Your building’s level', sub: 'Set by your bill' } : { title: 'Typical level', sub: 'For this type and size' }}
        outSub={stage < 2 ? 'Working…' : 'Ready'} label="Your inputs flowing into the model" />
      <ol className="steps-line">{steps.map((s, i) => <li key={i} className={i <= stage ? 'on' : ''}>{s}</li>)}</ol>
    </div>
  )
}

/* ---------- feedback ---------- */
export function Feedback({ forecastId }) {
  const [rating, setRating] = useState(0)
  const [actual, setActual] = useState('')
  const [comment, setComment] = useState('')
  const [allow, setAllow] = useState(false)
  const [state, setState] = useState('idle')
  const [err, setErr] = useState('')
  async function send(e) {
    e.preventDefault(); setErr(''); setState('sending')
    try {
      await api('/api/feedback', { method: 'POST', body: { forecast_id: forecastId, rating: rating || null, actual_kwh: actual ? Number(actual) : null, comment: comment || null, allow_training: allow } })
      setState('sent')
    } catch (ex) { setErr(ex.message); setState('idle') }
  }
  if (state === 'sent') return <div className="card fb-done"><Icon name="check" /> Thanks. Your feedback is saved.</div>
  return (
    <form className="card feedback" onSubmit={send}>
      <h3>How did this forecast do?</h3>
      <div className="stars" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map(n => (
          <button type="button" key={n} role="radio" aria-checked={rating === n} aria-label={`${n} out of 5`} onClick={() => setRating(n)} className={n <= rating ? 'on' : ''}>
            <Icon name="star" size={26} fill={n <= rating} />
          </button>))}
      </div>
      <div className="fb-grid">
        <label className="field"><span>Actual kWh for a day <span className="mute">(optional)</span></span>
          <input type="number" min="0" step="any" inputMode="decimal" value={actual} onChange={e => setActual(e.target.value)} /></label>
        <label className="field"><span>Comment <span className="mute">(optional)</span></span>
          <input value={comment} maxLength={1000} onChange={e => setComment(e.target.value)} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={allow} onChange={e => setAllow(e.target.checked)} />
        <span>You may use my actual readings to improve the model</span></label>
      {err && <p className="err">{err}</p>}
      <button className="btn quiet" disabled={state === 'sending' || (!rating && !actual && !comment.trim())}>{state === 'sending' ? 'Sending…' : 'Send feedback'}</button>
    </form>
  )
}

/* ---------- forecast result ---------- */
export function ForecastResult({ r }) {
  const peak = r.days.reduce((a, d) => (d.kwh > a.kwh ? d : a), r.days[0])
  const dname = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })
  return (
    <div className="result rise">
      <div className="res-head">
        <div>
          <p className="mute">{r.category}{r.location ? `, ${r.location}` : ''}</p>
          <h2>{r.days.length === 1 ? 'Forecast for the day' : `Next ${r.days.length} days`}</h2>
        </div>
        <div className="badges">
          <span className={'badge ' + (r.mode === 'typical' ? 'amber' : 'cyan')}>{r.mode === 'bill' ? 'Calibrated to your bill' : r.mode === 'readings' ? 'Calibrated to your daily readings' : 'Typical for this type'}</span>
          <span className="badge">{r.confidence === 'low' ? 'Lower confidence' : 'Normal confidence'}</span>
        </div>
      </div>
      <div className="kpis">
        <div className="kpi main"><span>Total</span><b><CountUp value={r.total_kwh} /> <small>kWh</small></b><em className="mute">Likely {fmt(r.total_low)} to {fmt(r.total_high)} kWh</em></div>
        <div className="kpi"><span>Daily average</span><b><CountUp value={r.total_kwh / r.days.length} /> <small>kWh</small></b></div>
        <div className="kpi"><span>Busiest day</span><b>{fmt(peak.kwh)} <small>kWh</small></b><em className="mute">{dname(peak.date)}</em></div>
      </div>
      <div className="card"><DailyChart days={r.days} /><p className="mute small">Line: most likely value. Shaded area: the range we expect 8 times out of 10.</p></div>
      <Notices items={r.warnings} />
      <div className="daylist">{r.days.map(d => (
        <div key={d.date} className="day">
          <b>{new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}</b>
          <span className="dk">{fmt(d.kwh)} kWh</span>
          <span className="mute narrow">{d.temp_min}° to {d.temp_max}°C</span>
        </div>))}</div>
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <p className="mute small">{r.weather_attribution}. Model {r.model_version}.</p>
    </div>
  )
}

/* ---------- yearly plan result ---------- */
export function PlanResult({ r, area }) {
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const span = r.total_high - r.total_low
  return (
    <div className="result rise">
      <div className="res-head">
        <div><p className="mute">{r.category}{area ? `, ${fmt(area)} m²` : ''}{r.location ? `, ${r.location}` : ''}</p><h2>Estimated yearly electricity</h2></div>
        <div className="badges"><span className="badge amber">Planning estimate</span><span className="badge">{r.confidence === 'low' ? 'Lower confidence' : 'Normal confidence'}</span></div>
      </div>
      <div className="kpis">
        <div className="kpi main"><span>Most likely per year</span><b><CountUp value={r.total_kwh / 1000} digits={0} /> <small>MWh</small></b><em className="mute">{fmt(r.total_kwh)} kWh</em></div>
        <div className="kpi"><span>Per m² per year</span><b><CountUp value={r.kwh_per_m2_year} /> <small>kWh</small></b></div>
        <div className="kpi"><span>Highest month</span><b>{MONTH[peak.month - 1]}</b><em className="mute">{fmt(peak.kwh)} kWh</em></div>
      </div>
      <div className="card range-card">
        <h3>Likely range for the year</h3>
        <div className="yrange"><div className="ybar"><span className="ymid" style={{ left: `${((r.total_kwh - r.total_low) / span) * 100}%` }} /></div>
          <div className="ylabels narrow"><span>{fmt(r.total_low / 1000)} MWh</span><span>{fmt(r.total_kwh / 1000)} MWh</span><span>{fmt(r.total_high / 1000)} MWh</span></div></div>
        <p className="mute small">8 out of 10 similar buildings fall inside this range. Where yours lands depends on how it is run: opening hours, equipment and cooling.</p>
      </div>
      <div className="card"><h3>Month by month</h3><MonthBars months={r.months} /><p className="mute small">Bars: most likely. Light band: likely range. Based on weather from {r.weather_period?.[0]} to {r.weather_period?.[1]}.</p></div>
      <Notices items={r.warnings} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <p className="mute small">{r.weather_attribution}. Model {r.model_version}.</p>
    </div>
  )
}
