import React, { useState } from 'react'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { CategoryPicker, Computing, PlanResult } from '../components/results.jsx'
import { Icon, PlaceSearch } from '../components/ui.jsx'
import { useRun } from './NewForecast.jsx'

export default function Plan() {
  const { meta } = useAuth()
  const [f, setF] = useState({ category: '', area: '', year: '', place: null })
  const set = (k, v) => setF(s => ({ ...s, [k]: v }))
  const [err, setErr] = useState('')
  const run = useRun()

  const submit = e => {
    e.preventDefault()
    const msg = !f.category ? 'Choose a building type.' : !(Number(f.area) >= 10) ? 'Enter the planned floor area in m² (at least 10).' : !f.place ? 'Search for the city and pick it from the list.' : ''
    setErr(msg); if (msg) return
    run.start(() => api('/api/plan', { method: 'POST', body: { category: f.category, floor_area_m2: Number(f.area), year_built: f.year ? Number(f.year) : null, location: f.place } }))
  }

  const inputs = [
    { id: 'type', label: 'Building type', value: f.category, feeds: 'both' },
    { id: 'area', label: 'Planned area', value: `${fmt(f.area || 0)} m²`, feeds: 'level' },
    { id: 'wx', label: 'Last year’s weather', value: f.place?.label.split(',')[0] || '', feeds: 'shape' },
    { id: 'cal', label: 'Calendar', value: '365 days', feeds: 'shape' },
  ]

  if (run.phase === 'computing') return <div className="page"><Computing inputs={inputs} bill={false} done={run.done}
    steps={[`Collecting a year of weather for ${f.place?.label.split(',')[0]}`, 'Applying the typical level for this type and size', 'Your yearly estimate is ready']} /></div>
  if (run.phase === 'result') return <div className="page"><div className="page-head"><button className="btn ghost" onClick={() => run.setPhase('form')}><Icon name="back" /> Change inputs</button></div><PlanResult r={run.result} area={Number(f.area)} /></div>

  return (
    <form className="page rise" onSubmit={submit} noValidate>
      <div className="page-head"><h1 className="page-title">Plan a new building</h1>
        <p className="mute">Opening a shop, school, gym or office? Get a yearly estimate before it exists. With no bill yet, you get the typical range for buildings like it.</p></div>
      <div className="card step-card">
        <h2>What will you build?</h2>
        {meta ? <CategoryPicker categories={meta.categories} value={f.category} onChange={v => set('category', v)} /> : <p className="mute">Loading building types…</p>}
        <div className="row2">
          <label className="field"><span>Planned floor area (m²)</span><input id="parea" type="number" min="10" inputMode="decimal" value={f.area} onChange={e => set('area', e.target.value)} placeholder="For example 400" />
            <small>{f.area ? `About ${fmt(Number(f.area) * 10.764)} square feet.` : 'Total indoor floor space.'}</small></label>
          <label className="field"><span>Year it opens <span className="mute">(optional)</span></span><input id="pyear" type="number" min="1800" max={new Date().getFullYear() + 5} value={f.year} onChange={e => set('year', e.target.value)} /><small>The year construction finished. Newer buildings often use less energy. Leave it blank if you’re not sure. The model learned from buildings built 1900 to 2016, so later years are treated like 2016.</small></label>
        </div>
        <h2 style={{ marginTop: '1.5rem' }}>Where?</h2>
        <p className="mute">We use last year’s temperature and humidity for this place, fetched automatically.</p>
        <PlaceSearch value={f.place} onChange={v => set('place', v)} />
        {(err || run.err) && <p className="err" role="alert">{err || run.err}</p>}
        <div className="step-nav"><span /><button className="btn primary big"><Icon name="plan" /> Estimate the year</button></div>
      </div>
    </form>
  )
}
