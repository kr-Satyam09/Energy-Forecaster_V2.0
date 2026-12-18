import React, { useCallback, useEffect, useState } from 'react'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { CategoryPicker, Computing, ForecastResult } from '../components/results.jsx'
import { Icon, PlaceSearch } from '../components/ui.jsx'

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d) }
const TODAY = iso(new Date())
const STEPS = ['Building', 'Place', 'Days', 'Recent use']

export function useRun() {
  // Runs the request while the node map plays; shows the result when both have finished.
  const [phase, setPhase] = useState('form')
  const [result, setResult] = useState(null)
  const [animDone, setAnimDone] = useState(false)
  const [err, setErr] = useState('')
  const start = async call => {
    setErr(''); setResult(null); setAnimDone(false); setPhase('computing')
    try { setResult(await call()) } catch (e) { setErr(e.message); setPhase('form') }
  }
  useEffect(() => { if (phase === 'computing' && animDone && result) setPhase('result') }, [phase, animDone, result])
  const done = useCallback(() => setAnimDone(true), [])
  return { phase, setPhase, result, err, start, done }
}

export default function NewForecast() {
  const { meta } = useAuth()
  const [step, setStep] = useState(0)
  const [f, setF] = useState({ category: '', area: '', year: '', place: null, start: TODAY, days: 7, extra: 'none', kwh: '', readText: '', rEnd: addDays(TODAY, -1), bs: addDays(TODAY, -31), be: addDays(TODAY, -1) })
  const set = (k, v) => setF(s => ({ ...s, [k]: v }))
  const run = useRun()
  const [stepErr, setStepErr] = useState('')

  const check = i => {
    if (i === 0 && !f.category) return 'Choose a building type.'
    if (i === 0 && !(Number(f.area) >= 10)) return 'Enter the floor area in square metres (at least 10).'
    if (i === 1 && !f.place) return 'Search for your city and pick it from the list.'
    if (i === 3 && f.extra === 'bill' && !(Number(f.kwh) > 0)) return 'Enter the kWh (units) from your bill.'
    if (i === 3 && f.extra === 'readings' && (readings.length < 14 || readings.length > 31)) return `Enter 14 to 31 daily readings. You have ${readings.length}.`
    if (i === 3 && f.extra === 'readings' && readings.some(v => !(v >= 0))) return 'Each reading must be a number of 0 or more.'
    return ''
  }
  const next = () => { const e = check(step); setStepErr(e); if (!e) setStep(s => s + 1) }

  const submit = () => {
    const e = check(3); setStepErr(e); if (e) return
    const body = { category: f.category, floor_area_m2: Number(f.area), year_built: f.year ? Number(f.year) : null, location: f.place, start_date: f.start, days: Number(f.days),
      bill: f.extra === 'bill' ? { kwh: Number(f.kwh), start_date: f.bs, end_date: f.be } : null,
      readings: f.extra === 'readings' ? { end_date: f.rEnd, kwh: readings } : null }
    run.start(() => api('/api/forecast', { method: 'POST', body }))
  }

  const readings = f.readText.split(/[\s,;]+/).filter(Boolean).map(Number)
  const calibrated = f.extra !== 'none'
  const inputs = [
    { id: 'type', label: 'Building type', value: f.category || '—', feeds: 'both' },
    { id: 'area', label: 'Floor area', value: f.area ? `${fmt(f.area)} m²` : '—', feeds: 'level' },
    { id: 'wx', label: `Weather, ${f.days} days`, value: f.place?.label.split(',')[0] || '—', feeds: 'shape' },
    { id: 'cal', label: 'Calendar', value: 'Mon to Sun', feeds: 'shape' },
    { id: 'bill', label: f.extra === 'readings' ? 'Your readings' : 'Your bill', value: f.extra === 'bill' && f.kwh ? `${fmt(f.kwh)} kWh` : f.extra === 'readings' ? `${readings.length} days` : 'Not added', feeds: 'level', optional: true },
  ]

  if (run.phase === 'computing') return (
    <div className="page"><Computing inputs={inputs} bill={calibrated} done={run.done}
      steps={[`Fetching weather for ${f.place?.label.split(',')[0]}`, f.extra === 'readings' ? 'Learning your building’s weekly rhythm' : f.extra === 'bill' ? 'Matching your bill and weekday pattern' : 'Applying the typical level and weekday pattern', 'Your forecast is ready']} /></div>
  )
  if (run.phase === 'result') return (
    <div className="page">
      <div className="page-head"><button className="btn ghost" onClick={() => run.setPhase('form')}><Icon name="back" /> Change inputs</button></div>
      <ForecastResult r={run.result} />
    </div>
  )

  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">Forecast my building</h1><p className="mute">Four short steps. The last one is optional.</p></div>
      <ol className="stepper" aria-label="Steps">{STEPS.map((s, i) => (
        <li key={s} className={i === step ? 'now' : i < step ? 'done' : ''}><button type="button" onClick={() => i < step && setStep(i)} disabled={i > step}>
          <span className="sn">{i < step ? <Icon name="check" size={16} /> : i + 1}</span>{s}</button></li>))}</ol>

      <div className="card step-card">
        {step === 0 && <>
          <h2>What kind of building is it?</h2>
          {meta ? <CategoryPicker categories={meta.categories} value={f.category} onChange={v => set('category', v)} /> : <p className="mute">Loading building types…</p>}
          <div className="row2">
            <label className="field"><span>Floor area (m²)</span><input id="area" type="number" min="10" inputMode="decimal" value={f.area} onChange={e => set('area', e.target.value)} placeholder="For example 2500" />
              <small>{f.area ? `About ${fmt(Number(f.area) * 10.764)} square feet.` : 'Total indoor floor space across all floors.'}</small></label>
            <label className="field"><span>Year built <span className="mute">(optional)</span></span><input id="year" type="number" min="1800" max={new Date().getFullYear()} value={f.year} onChange={e => set('year', e.target.value)} placeholder="For example 2005" /><small>The year construction finished. Newer buildings often use less energy. Leave it blank if you’re not sure. The model learned from buildings built 1900 to 2016, so later years are treated like 2016.</small></label>
          </div>
        </>}
        {step === 1 && <>
          <h2>Where is it?</h2>
          <p className="mute">We fetch the temperature and humidity for this place automatically, for every day of the forecast. You don’t need to enter them.</p>
          <PlaceSearch value={f.place} onChange={v => set('place', v)} />
        </>}
        {step === 2 && <>
          <h2>Which days?</h2>
          <div className="row2">
            <label className="field"><span>First day</span><input id="start" type="date" value={f.start} min={addDays(TODAY, -90)} max={addDays(TODAY, 14)} onChange={e => set('start', e.target.value)} /></label>
            <label className="field"><span>Number of days: <b>{f.days}</b></span><input id="days" type="range" min="1" max="14" value={f.days} onChange={e => set('days', e.target.value)} />
              <small>Up to 14 days, and no more than 15 days from today.</small></label>
          </div>
        </>}
        {step === 3 && <>
          <h2>Do you know how much it used recently?</h2>
          <p className="mute">Optional, but it makes the biggest difference. Typical daily error drops from about 58% to about 13% with last month’s bill, or about 11% with daily readings.</p>
          <div className="switch big" role="group" aria-label="Recent usage">
            <button type="button" aria-pressed={f.extra === 'none'} onClick={() => set('extra', 'none')}>No, skip this</button>
            <button type="button" aria-pressed={f.extra === 'bill'} onClick={() => set('extra', 'bill')}>Add my bill</button>
            <button type="button" aria-pressed={f.extra === 'readings'} onClick={() => set('extra', 'readings')}>Add daily readings</button>
          </div>
          {f.extra === 'readings' && <div className="readings-box">
            <label className="field"><span>Daily readings in kWh, oldest first</span>
              <textarea id="readings" value={f.readText} onChange={e => set('readText', e.target.value)} placeholder={'One number per line, or separated by commas. For example:\n1040, 1065, 1012, 998, 1050, 640, 560, ...'} />
              <small>14 to 31 days in a row. Take them from a smart meter app, or note the meter reading at the same time each day and subtract.</small></label>
            <div className="row2">
              <label className="field"><span>Date of the last reading</span><input id="rend" type="date" value={f.rEnd} min={addDays(TODAY, -60)} max={addDays(TODAY, -1)} onChange={e => set('rEnd', e.target.value)} /></label>
              <div className="field"><span>{readings.length} {readings.length === 1 ? 'day' : 'days'} entered{readings.length >= 14 && readings.length <= 31 ? ', ready' : ''}</span>
                {readings.length > 1 && readings.every(v => v >= 0) && <div className="spark" aria-hidden="true">{readings.slice(-31).map((v, i) => <span key={i} style={{ height: `${(v / Math.max(...readings)) * 100}%` }} />)}</div>}</div>
            </div>
          </div>}
          {f.extra === 'bill' && <div className="row3">
            <label className="field"><span>Units used (kWh)</span><input id="kwh" type="number" min="0" step="any" inputMode="decimal" value={f.kwh} onChange={e => set('kwh', e.target.value)} />
              <small>On most bills this is called “units consumed”. 1 unit = 1 kWh.</small></label>
            <label className="field"><span>Bill from</span><input id="bs" type="date" value={f.bs} min={addDays(TODAY, -92)} max={addDays(TODAY, -1)} onChange={e => set('bs', e.target.value)} /></label>
            <label className="field"><span>Bill to</span><input id="be" type="date" value={f.be} min={addDays(TODAY, -92)} max={addDays(TODAY, -1)} onChange={e => set('be', e.target.value)} />
              <small>7 to 62 days, ending in the last 3 months.</small></label>
          </div>}
        </>}
        {(stepErr || run.err) && <p className="err" role="alert">{stepErr || run.err}</p>}
        <div className="step-nav">
          {step > 0 ? <button className="btn ghost" onClick={() => { setStepErr(''); setStep(s => s - 1) }}><Icon name="back" /> Back</button> : <span />}
          {step < 3 ? <button className="btn primary" onClick={next}>Continue</button> : <button className="btn primary big" onClick={submit}><Icon name="bolt" /> Run forecast</button>}
        </div>
      </div>
    </div>
  )
}
