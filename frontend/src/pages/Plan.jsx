import React, { useState } from 'react'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { CategoryPicker, Computing, PlanResult } from '../components/results.jsx'
import { FormAside, Icon, PlaceSearch } from '../components/ui.jsx'
import { useRun } from './NewForecast.jsx'
import { CAT_HI, useT } from '../i18n.js'
import SizeField from '../components/Rooms.jsx'

export default function Plan() {
  const t = useT()
  const { meta } = useAuth()
  const [f, setF] = useState({ category: '', area: '', year: '', place: null })
  const set = (k, v) => setF(s => ({ ...s, [k]: v }))
  const [err, setErr] = useState('')
  const run = useRun()

  const submit = e => {
    e.preventDefault()
    const msg = !f.category ? 'Choose a building type.' : !(Number(f.area) >= 10) ? (f.size?.mode === 'area' || !f.size ? 'Enter the planned floor area (at least 10 m², or 108 ft²).' : 'Add the rooms: at least one.') : !f.place ? 'Search for the city and pick it from the list.' : ''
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
  if (run.phase === 'result') return <div className="page"><div className="page-head"><button className="btn ghost" onClick={() => run.setPhase('form')}><Icon name="back" /> {t('Change inputs')}</button></div><PlanResult r={run.result} area={Number(f.area)} place={f.place?.label.split(',')[0]} /></div>

  return (
    <form className="page rise" onSubmit={submit} noValidate>
      <div className="page-head"><h1 className="page-title">{t('Plan a new building')}</h1>
        <p className="mute">{t('Opening a shop, school, gym or office? Answer two questions and see how many units (kWh) it would use each month of a year, before it exists.')}</p></div>
      <div className="with-aside">
      <div className="card step-card">
        <h2>{t('What will you build?')}</h2>
        {meta ? <CategoryPicker categories={meta.categories} value={f.category} onChange={v => set('category', v)} /> : <p className="mute">Loading building types…</p>}
        <h2 className="h2-gap">{t('How big will it be?')}</h2>
        <SizeField category={f.category} value={f.size} idPrefix="parea" onChange={sz => setF(s => ({ ...s, size: sz, area: sz.area || '' }))} />
        <details className="more-details"><summary>{t('More details (optional)')}</summary>
          <label className="field narrow-field"><span>Year it opens</span><input id="pyear" type="number" min="1800" max={new Date().getFullYear() + 5} value={f.year} onChange={e => set('year', e.target.value)} /><small>Newer buildings often use a little less. Leave it blank if you’re not sure.</small></label>
        </details>
        <h2 className="h2-gap">{t('Which city or town?')}</h2>
        <p className="why"><Icon name="info" size={16} /><span>{t('We use a whole year of real weather from there, fetched automatically. Hot months mean more fans and AC.')}</span></p>
        <PlaceSearch value={f.place} onChange={v => set('place', v)} />
        {(err || run.err) && <p className="err" role="alert">{err || run.err}</p>}
        <div className="step-nav"><span /><button className="btn primary big"><Icon name="plan" /> {t('Show the yearly estimate')}</button></div>
      </div>
      <FormAside rows={[
          { label: 'Building', value: f.category ? `${t.lang === 'hi' ? (CAT_HI[f.category] || f.category) : f.category}${Number(f.area) >= 10 ? `, ${fmt(f.area)} m²` : ''}` : '' },
          { label: 'Place', value: f.place ? f.place.label.split(',')[0] : '' },
        ]}
        tip="We use last year’s real weather for the city, day by day, so hot months show up as heavy months."
        gets={['Units for every month of a year', 'A high month and a normal month for budgeting', 'The yearly bill in ₹ once you add your rate']} />
      </div>
    </form>
  )
}
