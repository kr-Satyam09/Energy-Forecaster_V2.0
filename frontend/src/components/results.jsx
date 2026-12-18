import React, { useEffect, useState } from 'react'
import { BillPanel, HourlyCurve, useTariff } from './insights.jsx'
import { rupees, yearBills } from '../tariff.js'
import { api, fmt } from '../api.js'
import FlowMap from './FlowMap.jsx'
import { CountUp, DailyChart, Icon, MonthCombo, Notices, Sparkle } from './ui.jsx'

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
  const [sel, setSel] = useState(0)
  const sd = r.days[sel], sdate = new Date(sd.date + 'T00:00:00')
  const dname = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })
  return (
    <div className="result rise">
      <div className="res-head">
        <div className="spark-anchor"><Sparkle />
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
      <p className="weather-note mute small"><Icon name="info" size={16} /> Temperature and humidity{r.location ? ` for ${r.location.split(',')[0]}` : ''} were fetched automatically for each day, so you don’t need to enter them. Pick a day to see its hours.</p>
      <div className="daylist" role="listbox" aria-label="Days">{r.days.map((d, i) => (
        <button type="button" role="option" aria-selected={i === sel} key={d.date} className="day" onClick={() => setSel(i)}>
          <b>{new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}</b>
          <span className="dk">{fmt(d.kwh)} kWh</span>
          <span className="mute narrow">{d.temp_min}° to {d.temp_max}°C</span>
          {d.humidity != null && <span className="mute narrow">Humidity {d.humidity}%</span>}
        </button>))}</div>
      <HourlyCurve profile={r.hourly} dayKwh={sd.kwh} weekend={sdate.getDay() === 0 || sdate.getDay() === 6}
        title={`Hour by hour on ${sdate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}`} />
      <BillPanel kind="period" units={r.total_kwh} days={r.days.length} low={r.total_low} high={r.total_high} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <p className="mute small">{r.weather_attribution}. Model {r.model_version}.</p>
    </div>
  )
}

/* ---------- yearly plan result ---------- */
function useMonthBills(kwh) {
  const [t, , ready] = useTariff()
  return ready ? yearBills(kwh, t).months.map(m => m.total) : null
}

export function PlanResult({ r, area }) {
  const bills = useMonthBills(r.months.map(m => m.kwh))
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const span = r.total_high - r.total_low
  return (
    <div className="result rise">
      <div className="res-head">
        <div className="spark-anchor"><Sparkle /><p className="mute">{r.category}{area ? `, ${fmt(area)} m²` : ''}{r.location ? `, ${r.location}` : ''}</p><h2>Estimated yearly electricity</h2></div>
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
      <div className="card"><h3>Month by month</h3><MonthCombo months={r.months} bills={bills} /><p className="mute small">Bars: most likely units. Thin marks: likely range. {bills ? 'Line: the bill at your rates.' : 'Line: average temperature. Add your rates below to see the bill instead.'} Based on last year’s weather, from {r.weather_period?.[0]} to {r.weather_period?.[1]}, fetched automatically.</p></div>
      <HourlyCurve profile={r.hourly} dayKwh={r.total_kwh / 365} title="Hour by hour on an average weekday" />
      <BillPanel kind="year" monthly={r.months.map(m => m.kwh)} />
      <Notices items={r.warnings} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <p className="mute small">{r.weather_attribution}. Model {r.model_version}.</p>
    </div>
  )
}

/* ---------- appliance planner result ---------- */
const STAR_ORDER = ['5', '4', '3', '2', '1']
function StarSavings({ items, months }) {
  const [t, , ready] = useTariff()
  const starred = items.filter(b => b.stars && b.kwh_year > 0)
  if (!starred.length) return null
  const total = months.map(m => m.kwh)
  const yearCost = ready ? yearBills(total, t).total : 0
  // Bill if only this appliance changed to `star`: scale its months, keep everything else.
  const costWith = (b, star) => {
    const k = b.stars.kwh_year[star] / b.kwh_year
    return yearBills(total.map((u, i) => u - b.months[i] + b.months[i] * k), t).total
  }
  const without = b => yearBills(total.map((u, i) => u - b.months[i]), t).total   // the rest of the building alone
  return (
    <div className="card stars-card">
      <div className="sec-head"><h3>Which star rating saves more</h3><span className="mute small">Same use, only the star rating changes</span></div>
      {starred.map((b, n) => {
        const best = STAR_ORDER.find(s => s in b.stars.kwh_year)
        const cur = b.stars.current, max = Math.max(...Object.values(b.stars.kwh_year))
        const saveUnits = b.kwh_year - b.stars.kwh_year[best]
        return (
          <div key={n} className="stars-item">
            <p className="stars-name"><b>{b.qty > 1 ? `${b.qty} × ` : ''}{b.name}</b> <span className="mute">{b.detail}</span></p>
            <div className="stars-ladder">
              {STAR_ORDER.filter(s => s in b.stars.kwh_year).map(s => (
                <div key={s} className={'sl' + (s === cur ? ' cur' : '')}>
                  <span className="sl-star">{s} <span aria-hidden="true">★</span><span className="sr">star</span></span>
                  <div className="sl-track"><i style={{ width: `${(b.stars.kwh_year[s] / max) * 100}%` }} /></div>
                  <span className="sl-val narrow">{fmt(b.stars.kwh_year[s])} units{ready ? `, ${rupees(costWith(b, s) - without(b))} a year` : ''}</span>
                </div>))}
            </div>
            <p className={'stars-say' + (cur === best ? ' good' : '')}>
              {b.kind === 'geyser' && b.stars.kwh_year[best] > b.kwh_year * 0.95 ? <>Stars change little here. A geyser’s stars measure heat lost while it stays switched on, so they matter most if it is kept on all day.</>
                : cur === best ? <>Already the most efficient rating.</>
                : <>A {best} star model would use <b>{fmt(saveUnits)} fewer units a year</b>{ready ? <>, about <b>{rupees(yearCost - costWith(b, best))}</b> less on your bills</> : ''}.</>}
            </p>
          </div>)
      })}
      {!ready && <p className="mute small">Add your rates in “Estimate my bill” below to see the savings in rupees.</p>}
      <p className="mute small">Units come from the BEE star-label bands. A real product’s label gives its exact figure; you can check any model in BEE’s free Star Label app.</p>
    </div>
  )
}

export function ApplianceResult({ r }) {
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const bills = useMonthBills(r.months.map(m => m.kwh))
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const cc = r.cross_check
  const span = cc ? Math.max(cc.typical.p90, cc.kwh_per_m2_year) * 1.1 : 1
  const hasAC = r.breakdown.some(b => b.kind === 'ac')
  return (
    <div className="result rise">
      <div className="res-head">
        <div className="spark-anchor"><Sparkle /><p className="mute">{r.category}{r.title ? `, ${r.title}` : ''}</p><h2>Appliance estimate</h2></div>
        <div className="badges"><span className="badge amber">From your appliance list</span></div>
      </div>
      <div className="kpis">
        <div className="kpi main"><span>Units per year</span><b><CountUp value={r.total_kwh} /> <small>kWh</small></b><em className="mute">about {fmt(r.total_kwh / 12)} a month</em></div>
        <div className="kpi"><span>Highest month</span><b>{MONTH[peak.month - 1]}</b><em className="mute">{fmt(peak.kwh)} kWh</em></div>
        <div className="kpi"><span>Biggest user</span><b className="kpi-text">{r.breakdown[0]?.name}</b><em className="mute">{Math.round((r.breakdown[0]?.share || 0) * 100)}% of the year</em></div>
      </div>
      <div className="card"><h3>Month by month</h3><MonthCombo months={r.months} bills={bills} />
        <p className="mute small">{bills ? 'Bars: units. Line: the bill at your rates.' : 'Bars: units each month. Add your rates below to see the bill as a line.'}</p></div>
      <div className="card"><h3>Where the units go</h3>
        <div className="hbars">{r.breakdown.map((b, i) => (
          <div key={i} className="hbar"><span>{b.qty > 1 ? `${b.qty} × ` : ''}{b.name}{b.detail ? <small className="mute">{b.detail}</small> : null}</span><div><i style={{ width: `${b.share * 100}%` }} /></div><b>{fmt(b.kwh_year)}</b></div>))}</div>
        <p className="mute small">Units a year for each appliance.</p>
      </div>
      <StarSavings items={r.breakdown} months={r.months} />
      {hasAC && <div className="notice info"><Icon name="alert" size={18} /><span>An AC’s units depend most on the heat. They follow the summer you chose: “Mild” is BEE’s standard test year, “Very hot” is the AC running near full power.</span></div>}
      {cc && <div className="card range-card">
        <h3>Compared with similar real buildings</h3>
        <div className="yrange"><div className="ybar"><span className="ymid" style={{ left: `${Math.min(cc.kwh_per_m2_year / span, 1) * 100}%` }} />
          <span className="yband" style={{ left: `${(cc.typical.p10 / span) * 100}%`, width: `${((cc.typical.p90 - cc.typical.p10) / span) * 100}%` }} /></div>
          <div className="ylabels narrow"><span>Yours: {fmt(cc.kwh_per_m2_year)} kWh per m² a year</span><span>Typical {fmt(cc.typical.p10)} to {fmt(cc.typical.p90)}</span></div></div>
        <div className={'notice' + (cc.position === 'within' ? ' info' : '')}><Icon name={cc.position === 'within' ? 'check' : 'alert'} size={18} /><span>{cc.message}</span></div>
      </div>}
      <BillPanel kind="year" monthly={r.months.map(m => m.kwh)} />
      <Notices items={r.warnings} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
    </div>
  )
}
