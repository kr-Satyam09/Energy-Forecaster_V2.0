import { Link } from 'react-router-dom'
import React, { useEffect, useState } from 'react'
import { BillPanel, HourlyCurve, useTariff } from './insights.jsx'
import { periodBill, rupees, yearBills } from '../tariff.js'
import { getPrefs, setPrefs } from '../prefs.js'
import Watt from './Watt.jsx'
import { ApplianceStory, BillStory, ForecastStory, PlanStory } from './story.jsx'
import { api, fmt, units } from '../api.js'
import { CAT_HI, useT } from '../i18n.js'
import FlowMap from './FlowMap.jsx'
import { CountUp, DailyChart, Icon, MonthCombo, Notices, Sparkle } from './ui.jsx'
import { BRAND } from '../brand.js'
import { co2kg, downloadCsv } from '../csv.js'

/* ---------- building type picker ---------- */
export function CategoryPicker({ categories, value, onChange }) {
  const t = useT()
  return (
    <div className="cats" role="radiogroup" aria-label="Building type">
      {categories.map(c => (
        <button type="button" key={c.name} role="radio" aria-checked={value === c.name} className="cat" onClick={() => onChange(c.name)}>
          <b>{c.name}{t.lang === 'hi' && CAT_HI[c.name] ? <span className="cat-hi" lang="hi"> · {CAT_HI[c.name]}</span> : null}</b>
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
  const [comment, setComment] = useState('')
  const [allow, setAllow] = useState(false)
  const [state, setState] = useState('idle')
  const [err, setErr] = useState('')
  async function send(e) {
    e.preventDefault(); setErr(''); setState('sending')
    try {
      await api('/api/feedback', { method: 'POST', body: { forecast_id: forecastId, rating: rating || null, comment: comment || null, allow_training: allow } })
      setState('sent')
    } catch (ex) { setErr(ex.message); setState('idle') }
  }
  if (state === 'sent') return <div className="card fb-done"><Icon name="check" /> Thanks. Your feedback is saved.</div>
  return (
    <form className="card feedback" onSubmit={send}>
      <h3>Rate this result</h3>
      <div className="stars" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map(n => (
          <button type="button" key={n} role="radio" aria-checked={rating === n} aria-label={`${n} out of 5`} onClick={() => setRating(n)} className={n <= rating ? 'on' : ''}>
            <Icon name="star" size={26} fill={n <= rating} />
          </button>))}
      </div>
      <label className="field"><span>Comment <span className="mute">(optional)</span></span>
        <input value={comment} maxLength={1000} onChange={e => setComment(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={allow} onChange={e => setAllow(e.target.checked)} />
        <span>You may use my feedback to improve the model</span></label>
      {err && <p className="err">{err}</p>}
      <button className="btn quiet" disabled={state === 'sending' || (!rating && !comment.trim())}>{state === 'sending' ? 'Sending…' : 'Send feedback'}</button>
    </form>
  )
}

/* ---------- units or rupees, and the printable report ---------- */
// Show results in units (kWh) or rupees. Rupees use the rates typed into "Estimate my bill":
// the average price per unit for this result (fixed charges, slabs and tax included).
function useMoney(totalKwh, billTotal) {
  const [mode, setMode] = useState(getPrefs().show === 'rs' ? 'rs' : 'kwh')
  const rate = billTotal != null && totalKwh > 0 ? billTotal / totalKwh : null
  const set = m => { setMode(m); setPrefs({ ...getPrefs(), show: m }) }
  return { mode, set, rate, rs: mode === 'rs' && rate != null }
}
function Val({ kwh, m, digits = 0 }) {
  return m.rs ? <>₹<CountUp value={kwh * m.rate} digits={digits} /></> : <><CountUp value={kwh} digits={digits} /> <small>kWh</small></>
}
const plain = (kwh, m) => (m.rs ? rupees(kwh * m.rate) : `${fmt(kwh)} kWh`)

export function ResultTools({ m, title, csv }) {
  const t = useT()
  const print = () => { const old = document.title; document.title = title; window.print(); document.title = old }
  const save = () => downloadCsv(`${title}.csv`, csv.head, csv.rows)
  return (
    <div className="res-tools">
      {m && <div className="show-switch" role="group" aria-label={t('Show in')}>
        <span className="mute small">{t('Show in')}</span>
        <div className="switch sm">
          <button type="button" aria-pressed={!m.rs} onClick={() => m.set('kwh')}>{t('Units')}</button>
          <button type="button" aria-pressed={m.rs} disabled={m.rate == null} onClick={() => m.set('rs')} title={m.rate == null ? t('Add your rate in “Estimate my bill” to see rupees.') : undefined}>₹</button>
        </div>
        {m.mode === 'rs' && m.rate == null && <span className="mute small">{t('Add your rate in “Estimate my bill” to see rupees.')}</span>}
      </div>}
      <button type="button" className="btn ghost sm" onClick={print}><Icon name="print" /> {t('Print or save as PDF')}</button>
      {csv && <button type="button" className="btn ghost sm" onClick={save}><Icon name="file" /> {t('Download CSV')}</button>}
    </div>
  )
}

// Only on paper: a header that says what this is, and a footer with the limits.
function PrintHead({ title, sub }) {
  const when = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <div className="print-head" aria-hidden="true">
      <Watt mood="happy" size={44} />
      <div><b>{BRAND}</b><span>{title}{sub ? `, ${sub}` : ''}</span><small>Made on {when}</small></div>
    </div>
  )
}
function PrintFoot() {
  return <p className="print-foot" aria-hidden="true">An estimate from a free, non-commercial student project, not a bill. Weather data by Open-Meteo.com (CC BY 4.0). Figures depend on how the building is run.</p>
}

/* ---------- forecast vs actual ---------- */
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const shortDay = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

/* The grid's CO₂ for these units (India's average; see csv.js for the source). */
export function Carbon({ kwh, what }) {
  const t = useT()
  const kg = co2kg(kwh)
  const amount = kg >= 1000 ? `${fmt(kg / 1000, kg >= 10000 ? 0 : 1)} ${t('tonnes')}` : `${fmt(kg)} kg`
  return (
    <p className="carbon"><Icon name="info" size={16} />
      <span>{t('About')} <b>{amount}</b> {t('of CO₂ from the grid')} {t(what)}. <span className="mute">{t('India’s grid average: 0.675 kg per unit (Central Electricity Authority, 2025-26).')}</span></span></p>
  )
}

/* Days the meter read far above the forecast's likely range: worth a look ("did something stay on?"). */
export function unusualDays(days, actuals) {
  return days.filter(d => actuals[d.date] != null && actuals[d.date] > d.high && actuals[d.date] > d.kwh * 1.25)
    .sort((a, b) => actuals[b.date] / b.kwh - actuals[a.date] / a.kwh).slice(0, 3)
}

function ActualsCard({ r, cmp, onSaved }) {
  const today = localToday()
  const past = r.days.filter(d => d.date < today)          // a day's units are known once it is over
  const [vals, setVals] = useState(() => Object.fromEntries(r.days.map(d => [d.date, r.actuals?.[d.date] != null ? String(r.actuals[d.date]) : ''])))
  const [allow, setAllow] = useState(!!r.actuals_allow_training)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(!cmp)
  if (!past.length) return (
    <div className="card actuals"><h3>Forecast vs actual</h3>
      <p className="mute">Come back after {shortDay(r.days[0].date)} to enter what your meter read. You’ll see how close the forecast was, day by day.</p></div>)
  async function save(e) {
    e.preventDefault(); setErr('')
    const days = past.filter(d => vals[d.date] !== '').map(d => ({ date: d.date, kwh: Number(vals[d.date]) }))
    if (days.some(d => !(d.kwh >= 0))) { setErr('Use numbers of 0 or more, in kWh (units).'); return }
    setBusy(true)
    try { const out = await api(`/api/forecasts/${r.forecast_id}/actuals`, { method: 'PUT', body: { days, allow_training: allow } }); onSaved(out); setOpen(!out.comparison) }
    catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }
  const good = cmp && cmp.wape_pct != null && cmp.wape_pct <= 15
  return (
    <div className="card actuals">
      <div className="sec-head"><h3>Forecast vs actual</h3>{cmp && !open && <button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>Edit readings</button>}</div>
      {cmp && <div className="act-sum">
        <div className="kpi main"><span>Off by, on average</span><b>{fmt(cmp.wape_pct, 1)}<small>%</small></b><em className="mute">over {cmp.n_days} {cmp.n_days === 1 ? 'day' : 'days'}</em></div>
        <div className="kpi"><span>Total</span><b className="kpi-text">{fmt(cmp.total_actual)} <small>kWh read</small></b>
          <em className="mute">Forecast {fmt(cmp.total_predicted)} kWh ({cmp.total_error_pct > 0 ? '+' : ''}{fmt(cmp.total_error_pct, 1)}%)</em></div>
        <div className="kpi"><span>Inside the likely range</span><b>{cmp.inside_range} <small>of {cmp.n_days} days</small></b></div>
        <p className={'act-say ' + (good ? 'good' : '')}>{good ? 'Close. That’s in line with the model’s tested accuracy.' : 'Further off than usual. A bill or daily readings when you forecast makes the next one closer.'}</p>
      </div>}
      {cmp && unusualDays(r.days, r.actuals || {}).map(d => (
        <p key={d.date} className="notice unusual" role="status"><Icon name="alert" size={18} />
          <span><b>Unusual day: {shortDay(d.date)}.</b> The meter read {units(r.actuals[d.date])} units, above the likely {units(d.low)} to {units(d.high)}. Did something stay on, such as an AC, a heater, a pump or a geyser?</span></p>))}
      {open && <form onSubmit={save} className="act-form">
        <p className="mute small">Enter the units (kWh) your meter recorded for each day that has passed. Leave a day blank if you don’t know it. Tip: read the meter at the same time every day; today’s reading minus yesterday’s is yesterday’s units. Smart-meter apps show daily units directly.</p>
        <div className="act-rows">
          <div className="act-row head" aria-hidden="true"><span>Day</span><span>Forecast</span><span>Meter read (kWh)</span></div>
          {past.map(d => (
            <label key={d.date} className="act-row">
              <span>{shortDay(d.date)}</span>
              <span className="mute narrow">{units(d.kwh)} <small>({units(d.low)} to {units(d.high)})</small></span>
              <input type="number" min="0" step="any" inputMode="decimal" value={vals[d.date]} aria-label={`Meter reading for ${shortDay(d.date)} in kWh`}
                onChange={e => setVals(v => ({ ...v, [d.date]: e.target.value }))} />
            </label>))}
        </div>
        {past.length < r.days.length && <p className="mute small">{r.days.length - past.length} more {r.days.length - past.length === 1 ? 'day' : 'days'} can be added once {r.days.length - past.length === 1 ? 'it is' : 'they are'} over.</p>}
        <label className="check"><input type="checkbox" checked={allow} onChange={e => setAllow(e.target.checked)} />
          <span>You may use these readings to improve the model (optional)</span></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="cta"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Compare with the forecast'}</button>
          {cmp && <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>}</div>
      </form>}
    </div>
  )
}

/* ---------- forecast result ---------- */
/* Homes: the person's appliance list added up (appliance planner maths), beside the model's forecast. */
function ApplianceCheck({ c, perDay }) {
  const t = useT()
  if (!c || !c.items?.length) return null
  const max = c.items[0].kwh_month
  const far = perDay > 0 && (c.kwh_day / perDay > 1.6 || perDay / c.kwh_day > 1.6)
  return (
    <div className="card appl-check">
      <h3>{t('Your appliances add up to')} {units(c.kwh_month)} {t('units a month')}</h3>
      <p className="mute">{t('About')} {units(c.kwh_day)} {t('a day, using ordinary sizes and hours for each appliance. The forecast says about')} {units(perDay)} {t('a day, from real homes like yours and the weather.')}</p>
      <ul className="ac-list">
        {c.items.slice(0, 8).map(i => (
          <li key={i.kind}><span>{t(i.name)}{i.qty > 1 ? ` × ${i.qty}` : ''}</span>
            <span className="ac-bar" aria-hidden="true"><i style={{ width: `${(i.kwh_month / max) * 100}%` }} /></span>
            <b>{units(i.kwh_month)}</b></li>))}
      </ul>
      {far && <p className="notice tip">{t('These two differ a lot. Your hours of use may be unusual: add a recent bill and the forecast will follow your home.')}</p>}
      <p className="mute small">{t('Want to change sizes, star ratings or hours? Use the appliance planner.')}</p>
    </div>
  )
}

export function ForecastResult({ r }) {
  const [tf, , ready] = useTariff()
  const m = useMoney(r.total_kwh, ready ? periodBill(r.total_kwh, r.days.length, tf).total : null)
  const [cmp, setCmp] = useState(r.comparison || null)
  const [actuals, setActuals] = useState(r.actuals || {})
  const peak = r.days.reduce((a, d) => (d.kwh > a.kwh ? d : a), r.days[0])
  const [sel, setSel] = useState(0)
  const sd = r.days[sel], sdate = new Date(sd.date + 'T00:00:00')
  const dname = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })
  return (
    <div className="result rise">
      <PrintHead title={`Forecast, next ${r.days.length} days`} sub={[r.category, r.location?.split(',')[0]].filter(Boolean).join(', ')} />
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
      <ResultTools m={m} title={`${BRAND} - ${r.category} forecast`} csv={{ head: ['date', 'kwh', 'low', 'high', 'temp_min_c', 'temp_max_c', 'meter_kwh'],
        rows: r.days.map(d => [d.date, d.kwh, d.low, d.high, d.temp_min, d.temp_max, actuals[d.date] ?? '']) }} />
      <ForecastStory r={r} cmp={cmp} />
      <div className="kpis">
        <div className="kpi main"><span>Total</span><b><Val kwh={r.total_kwh} m={m} /></b><em className="mute">Likely {plain(r.total_low, m)} to {plain(r.total_high, m)}</em></div>
        <div className="kpi"><span>Daily average</span><b><Val kwh={r.total_kwh / r.days.length} m={m} /></b></div>
        <div className="kpi"><span>Busiest day</span><b><Val kwh={peak.kwh} m={m} /></b><em className="mute">{dname(peak.date)}</em></div>
      </div>
      <div className="card"><DailyChart days={r.days} actuals={actuals} /><p className="mute small">Line: most likely value. Shaded area: the range we expect 8 times out of 10.{Object.keys(actuals).length ? ' Amber diamonds: what the meter read.' : ''}</p></div>
      {r.category === 'Home' && <ApplianceCheck c={r.appliance_check} perDay={r.total_kwh / r.days.length} />}
      {r.forecast_id && <ActualsCard r={{ ...r, actuals }} cmp={cmp} onSaved={out => { setCmp(out.comparison); setActuals(out.actuals) }} />}
      <Notices items={r.warnings} />
      <p className="weather-note mute small"><Icon name="info" size={16} /> Temperature and humidity{r.location ? ` for ${r.location.split(',')[0]}` : ''} were fetched automatically for each day, so you don’t need to enter them. Pick a day to see its hours.</p>
      <div className="daylist" role="listbox" aria-label="Days">{r.days.map((d, i) => (
        <button type="button" role="option" aria-selected={i === sel} key={d.date} className="day" onClick={() => setSel(i)}>
          <b>{new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}</b>
          <span className="dk">{units(d.kwh)} kWh</span>
          <span className="mute narrow">{d.temp_min}° to {d.temp_max}°C</span>
          {d.humidity != null && <span className="mute narrow">Humidity {d.humidity}%</span>}
        </button>))}</div>
      <HourlyCurve profile={r.hourly} home={r.category === 'Home'} dayKwh={sd.kwh} weekend={sdate.getDay() === 0 || sdate.getDay() === 6}
        title={`Hour by hour on ${sdate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}`} />
      <BillPanel kind="period" units={r.total_kwh} days={r.days.length} low={r.total_low} high={r.total_high} />
      <Carbon kwh={r.total_kwh} what={r.days.length === 1 ? 'on this day' : `over these ${r.days.length} days`} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <PrintFoot />
      <p className="mute small">{r.weather_attribution}. Model {r.model_version}.</p>
    </div>
  )
}

/* ---------- yearly plan result ---------- */
function useMonthBills(kwh) {
  const [t, , ready] = useTariff()
  return ready ? yearBills(kwh, t).months.map(m => m.total) : null
}

export function PlanResult({ r, area, place }) {
  const [tf, , ready] = useTariff()
  const m = useMoney(r.total_kwh, ready ? yearBills(r.months.map(x => x.kwh), tf).total : null)
  const bills = useMonthBills(r.months.map(m => m.kwh))
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const span = r.total_high - r.total_low
  return (
    <div className="result rise">
      <PrintHead title="Yearly plan" sub={[r.category, `${fmt(area)} m²`, place].filter(Boolean).join(', ')} />
      <div className="res-head">
        <div className="spark-anchor"><Sparkle /><p className="mute">{r.category}{area ? `, ${fmt(area)} m²` : ''}{r.location ? `, ${r.location}` : ''}</p><h2>Estimated yearly electricity</h2></div>
        <div className="badges"><span className="badge amber">Planning estimate</span><span className="badge">{r.confidence === 'low' ? 'Lower confidence' : 'Normal confidence'}</span></div>
      </div>
      <ResultTools m={m} title={`${BRAND} - ${r.category} yearly plan`} csv={{ head: ['month', 'kwh', 'low', 'high', 'temp_mean_c'],
        rows: r.months.map(x => [MONTH[x.month - 1], x.kwh, x.low, x.high, x.temp_mean ?? '']) }} />
      <PlanStory r={r} area={area} place={place} />
      <div className="kpis">
        <div className="kpi main"><span>Most likely per year</span><b>{m.rs ? <Val kwh={r.total_kwh} m={m} /> : <><CountUp value={r.total_kwh / 1000} digits={0} /> <small>MWh</small></>}</b><em className="mute">{m.rs ? `${fmt(r.total_kwh)} kWh` : `${fmt(r.total_kwh)} kWh`}</em></div>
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
      <Carbon kwh={r.total_kwh} what="in a year" />
      <Notices items={r.warnings} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <PrintFoot />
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
  const [tf, , ready] = useTariff()
  const m = useMoney(r.total_kwh, ready ? yearBills(r.months.map(x => x.kwh), tf).total : null)
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const bills = useMonthBills(r.months.map(m => m.kwh))
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const cc = r.cross_check
  const span = cc ? Math.max(cc.typical.p90, cc.kwh_per_m2_year) * 1.1 : 1
  const hasAC = r.breakdown.some(b => b.kind === 'ac')
  return (
    <div className="result rise">
      <PrintHead title="Appliance estimate" sub={[r.category, r.title].filter(Boolean).join(', ')} />
      <div className="res-head">
        <div className="spark-anchor"><Sparkle /><p className="mute">{r.category}{r.title ? `, ${r.title}` : ''}</p><h2>Appliance estimate</h2></div>
        <div className="badges"><span className="badge amber">From your appliance list</span></div>
      </div>
      <ResultTools m={m} title={`${BRAND} - appliance estimate`} csv={{ head: ['appliance', 'quantity', 'detail', 'kwh_per_year', 'share_pct'],
        rows: r.breakdown.map(b => [b.name, b.qty, b.detail || '', b.kwh_year, Math.round(b.share * 1000) / 10]) }} />
      <ApplianceStory r={r} />
      <div className="kpis">
        <div className="kpi main"><span>{m.rs ? 'Cost per year' : 'Units per year'}</span><b><Val kwh={r.total_kwh} m={m} /></b><em className="mute">about {plain(r.total_kwh / 12, m)} a month</em></div>
        <div className="kpi"><span>Highest month</span><b>{MONTH[peak.month - 1]}</b><em className="mute">{plain(peak.kwh, m)}</em></div>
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
      <Carbon kwh={r.total_kwh} what="in a year" />
      <Notices items={r.warnings} />
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <PrintFoot />
    </div>
  )
}

/* ---------- bill check result ---------- */
export function BillResult({ r }) {
  const cw = r.compared_with
  const tp = r.typical_per_month
  return (
    <div className="result rise">
      <PrintHead title="Bill check" sub={`${r.start_date} to ${r.end_date}`} />
      <div className="res-head">
        <div className="spark-anchor"><Sparkle /><p className="mute">{cw.kind === 'home' ? cw.label : `${r.category}, ${fmt(cw.floor_area_m2)} m²`}</p><h2>Bill check</h2></div>
        <div className="badges"><span className="badge amber">{new Date(r.start_date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} to {new Date(r.end_date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
      </div>
      <ResultTools title={`${BRAND} - bill check`} csv={{ head: ['item', 'value'], rows: [['from', r.start_date], ['to', r.end_date], ['days', r.days], ['units_kwh', r.units],
        ['units_per_day', r.per_day], ['units_per_month', r.per_month], ['higher_than_pct_of_similar', r.position], ['verdict', r.verdict],
        ['typical_month_low_kwh', r.typical_per_month.p25], ['typical_month_high_kwh', r.typical_per_month.p75], ['amount_rs', r.amount ?? ''], ['rate_rs_per_unit', r.rate ?? '']] }} />
      <BillStory r={r} />
      <Notices items={r.warnings} />
      <Carbon kwh={r.units} what="for this bill" />
      <p><Link className="btn ghost sm" to={`/app/split?units=${r.units}&days=${r.days}${r.amount ? `&amount=${r.amount}` : ''}`}><Icon name="users" size={16} /> Split this bill between flatmates</Link></p>
      <div className="card gauge-card">
        <h3>Compared with {cw.kind === 'home' ? `${fmt(cw.homes)} similar homes` : 'similar buildings'}</h3>
        <div className="gauge" role="img" aria-label={`Your bill is higher than about ${r.position}% of similar ${cw.kind === 'home' ? 'homes' : 'buildings'}.`}>
          <div className="g-track"><i className="g-low" /><i className="g-mid" /><i className="g-high" /><i className="g-top" /></div>
          <span className={'g-mark ' + r.verdict} style={{ left: `${Math.min(Math.max(r.position, 1), 99)}%` }}><b>You</b></span>
        </div>
        <div className="g-labels" aria-hidden="true"><span>Lower than most</span><span>Normal</span><span>Higher than most</span></div>
        <div className="kpis">
          <div className="kpi main"><span>Your use</span><b>{fmt(r.per_month)} <small>units a month</small></b><em className="mute">{fmt(r.per_day, 1)} a day</em></div>
          <div className="kpi"><span>Typical (middle half)</span><b className="kpi-text">{fmt(tp.p25)} to {fmt(tp.p75)}</b><em className="mute">units a month</em></div>
          <div className="kpi"><span>{r.rate != null ? 'You paid per unit' : 'Most similar ones'}</span><b className="kpi-text">{r.rate != null ? rupees(r.rate, 2) : `under ${fmt(tp.p90)}`}</b><em className="mute">{r.rate != null ? 'including charges and taxes' : 'units a month (9 in 10)'}</em></div>
        </div>
        <p className="mute small">{cw.kind === 'home'
          ? <>Compared with real homes measured every day by Prayas (Energy Group)’s eMARC meters in Maharashtra and Uttar Pradesh, 2018–2020, for the same season. Homes elsewhere, or with more people, can use more.</>
          : <>Compared with the typical use per m² of {r.category.toLowerCase()} buildings in the model’s training data (BDG2, North America and Europe).</>}</p>
      </div>
      {r.plan && <div className="card">
        <h3>Your bill against your appliance list</h3>
        <div className="plan-vs">
          <div className="pv-row"><span>Your bill</span><div><i className="pv-bill" style={{ width: '100%' }} /></div><b>{fmt(r.units)}</b></div>
          <div className="pv-row"><span>{r.plan.title || 'Appliance list'}</span><div><i className="pv-plan" style={{ width: `${Math.min(100, (r.plan.units / r.units) * 100)}%` }} /></div><b>{fmt(r.plan.units)}</b></div>
        </div>
        <p className="mute small">Units for the same {r.days} days. {r.plan.gap_units > 0 ? `${fmt(r.plan.gap_units)} units (${fmt(r.plan.gap_pct, 0)}%) are not explained by the list.` : `The list expects ${fmt(-r.plan.gap_units)} units more than the bill.`}</p>
      </div>}
      {r.reasons?.length > 0 && <div className="card reasons">
        <h3>{r.verdict === 'high' || r.verdict === 'a_bit_high' || (r.plan && r.plan.gap_pct > 15) ? 'What might explain it' : 'Good to know'}</h3>
        <ol>{r.reasons.map((x, i) => <li key={i}>{x}</li>)}</ol>
        {!r.plan && <Link className="btn ghost sm" to="/app/appliances">Make an appliance list</Link>}
      </div>}
      {r.forecast_id && <Feedback forecastId={r.forecast_id} />}
      <PrintFoot />
    </div>
  )
}
