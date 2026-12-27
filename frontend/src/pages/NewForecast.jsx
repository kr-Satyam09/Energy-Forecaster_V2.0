import React, { useCallback, useEffect, useState } from 'react'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { CategoryPicker, Computing, ForecastResult } from '../components/results.jsx'
import { FormAside, Icon, PlaceSearch, StepSlide } from '../components/ui.jsx'
import { CAT_HI as catHi, useT } from '../i18n.js'
import SizeField from '../components/Rooms.jsx'
import BillReader, { UnitsWarning } from '../components/BillReader.jsx'

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d) }
const TODAY = iso(new Date())
const STEPS = ['Building', 'Place', 'Days', 'Your usage']
const TIPS = [
  'Just count the rooms: we add the walls and corridors. A rough count is fine; a bill, if you add one, sets the level anyway.',
  'Any city or town works. We fetch its weather for each day, so you never type a temperature.',
  'Pick a past week if you want to compare the forecast with your meter afterwards.',
  'A bill makes the forecast about 4 times closer. Daily readings make it closer still.',
]
/* What a home has. AC and water heating (geyser or immersion rod) pick which group of Indian
   homes it is compared with; a room heater adds units on cold days; the whole list is also added
   up with the appliance planner's maths and shown beside the forecast. */
const HAS = [
  ['Cooling and heating', [['fan', 'Ceiling fans', 50], ['ac', 'Air conditioners', 20], ['cooler', 'Air coolers', 20], ['heater', 'Room heaters or blowers', 10]]],
  ['Water', [['geyser', 'Geysers', 10], ['immersion', 'Immersion rods', 10], ['pump', 'Water pumps', 5]]],
  ['Kitchen and home', [['light', 'Lights (bulbs and tubes)', 100], ['fridge', 'Refrigerators', 5], ['tv', 'Televisions', 10], ['washer', 'Washing machines', 5],
    ['iron', 'Irons', 5], ['inverter', 'Inverters (battery backup)', 5], ['laptop', 'Computers or laptops', 20]]],
  ['People', [['people', 'People living here', 50]]],
]
export const HOME_START = { fan: 3, light: 8, ac: 0, cooler: 1, heater: 0, geyser: 1, immersion: 0, pump: 0, fridge: 1, tv: 1, washer: 1, iron: 1, inverter: 0, laptop: 1, people: 4 }
/* Colleges, schools and hostels: how full will it be? (as a share of a normal term day).
   The presets come from the IIIT-Delhi campus data: a semester break there meant this share of the
   usual people on site (see docs/campus.md). */
function StudentsField({ id, label, hint, value, onChange, presets }) {
  const t = useT()
  const chips = [['Normal term', 100], ['Semester break', presets?.low_activity ?? 50], ['Mostly empty', 15]]
  return (
    <fieldset className="students">
      <legend>{t(label)}</legend>
      <div className="chips" role="group" aria-label={t(label)}>
        {chips.map(([name, pct]) => <button key={name} type="button" className="chip" aria-pressed={Number(value) === pct} onClick={() => onChange(pct)}>{t(name)} <small>{pct}%</small></button>)}
      </div>
      <label className="field"><span>{t('Share of the usual students present')}: <b>{value}%</b></span>
        <input id={id} type="range" min="0" max="120" step="1" value={value} onChange={e => onChange(Number(e.target.value))} />
        <small>{t(hint)}</small></label>
    </fieldset>
  )
}

function HomeHas({ value, onChange }) {
  const t = useT()
  return (
    <div className="home-has">
      <h3>{t('What does the home have?')}</h3>
      {HAS.map(([group, rows]) => (
        <fieldset key={group} className="has-group">
          <legend>{t(group)}</legend>
          <div className="rooms">
            {rows.map(([k, label, max]) => {
              const n = Number(value?.[k]) || 0, min = k === 'people' ? 1 : 0
              return (
                <div className="room-row" key={k}>
                  <span className="room-name"><b>{t(label)}</b></span>
                  <span className="counter">
                    <button type="button" disabled={n <= min} aria-label={`${t('Fewer')}: ${t(label)}`} onClick={() => onChange({ ...value, [k]: Math.max(min, n - 1) })}>−</button>
                    <input id={`has-${k}`} type="number" min={min} max={max} value={n} aria-label={t(label)} onChange={e => onChange({ ...value, [k]: Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))) })} />
                    <button type="button" disabled={n >= max} aria-label={`${t('More')}: ${t(label)}`} onClick={() => onChange({ ...value, [k]: Math.min(max, n + 1) })}>+</button>
                  </span>
                </div>)
            })}
          </div>
        </fieldset>))}
      <p className="why"><Icon name="info" size={16} /><span>{t('An AC changes a home’s bill the most, then water heating. We compare your home with real Indian homes that have the same, add a room heater on cold days, and add up your whole list as a second opinion.')}</span></p>
    </div>
  )
}
const Why = ({ children }) => <p className="why"><Icon name="info" size={16} /><span>{children}</span></p>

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
  const t = useT()
  const { meta } = useAuth()
  const [step, setStep] = useState(0)
  const [f, setF] = useState({ students: 100, billStudents: 100, home: HOME_START, custom: false, category: '', area: '', year: '', place: null, start: TODAY, days: 7, extra: 'none', kwh: '', readText: '', rEnd: addDays(TODAY, -1), bs: addDays(TODAY, -31), be: addDays(TODAY, -1) })
  const [filled, setFilled] = useState({})          // bill fields filled from a photo or PDF, marked until edited
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); if (filled[k]) setFilled(x => ({ ...x, [k]: false })) }
  const run = useRun()
  const [stepErr, setStepErr] = useState('')

  const check = i => {
    if (i === 0 && !f.category) return 'Choose a building type.'
    if (i === 0 && !(Number(f.area) >= 10)) return f.size?.mode === 'area' || !f.size ? 'Enter the floor area (at least 10 m², or 108 ft²).' : 'Add the rooms: at least one.'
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
      ...(f.category === 'Home' ? { home: f.home } : {}),
      ...(campus ? { students: { pct: Number(f.students), bill_pct: Number(f.billStudents) } } : {}),
      bill: f.extra === 'bill' ? { kwh: Number(f.kwh), start_date: f.bs, end_date: f.be } : null,
      readings: f.extra === 'readings' ? { end_date: f.rEnd, kwh: readings } : null }
    run.start(() => api('/api/forecast', { method: 'POST', body }))
  }

  const readings = f.readText.split(/[\s,;]+/).filter(Boolean).map(Number)
  const campus = !!meta?.campus?.categories?.[f.category]               // a college, school or hostel
  const presets = meta?.campus?.presets?.[f.category]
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
      <div className="page-head"><button className="btn ghost" onClick={() => run.setPhase('form')}><Icon name="back" /> {t('Change inputs')}</button></div>
      <ForecastResult r={run.result} />
    </div>
  )

  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">{t('Forecast the next days')}</h1><p className="mute">{t('Four quick questions about a building that’s already in use. You’ll see how many units (kWh) it will use each day, the busiest day, and the cost if you add your rate.')}</p></div>
      <ol className="stepper" aria-label="Steps">{STEPS.map((s, i) => (
        <li key={s} className={i === step ? 'now' : i < step ? 'done' : ''}><button type="button" onClick={() => i < step && setStep(i)} disabled={i > step}>
          <span className="sn">{i < step ? <Icon name="check" size={16} /> : i + 1}</span>{t(s)}</button></li>))}</ol>

      <div className="with-aside">
      <div className="card step-card">
        <StepSlide step={step}>
        {step === 0 && <>
          <h2>{t('What kind of building is it?')}</h2>
          <Why>{t('Different buildings use electricity differently: a hostel peaks at night, an office in the afternoon.')}</Why>
          {meta ? <CategoryPicker categories={[...(meta.home_available ? [{ name: 'Home', description: t('A flat or a house: where you live'), confidence: 'normal' }] : []), ...meta.categories]}
            value={f.category} onChange={v => set('category', v)} /> : <p className="mute">Loading building types…</p>}
          <h2 className="h2-gap">{t('How big is it?')}</h2>
          <SizeField category={f.category} value={f.size} idPrefix="area" onChange={sz => setF(s => ({ ...s, size: sz, area: sz.area || '' }))} />
          {f.category === 'Home' && <HomeHas value={f.home} onChange={h => set('home', h)} />}
          <details className="more-details"><summary>{t('More details (optional)')}</summary>
            <label className="field narrow-field"><span>Year it was built</span><input id="year" type="number" min="1800" max={new Date().getFullYear()} value={f.year} onChange={e => set('year', e.target.value)} placeholder="For example 2005" /><small>Newer buildings often use a little less. Leave it blank if you’re not sure.</small></label>
          </details>
        </>}
        {step === 1 && <>
          <h2>{t('Which city or town is it in?')}</h2>
          <Why>{t('We look up the weather forecast for every day there, automatically. Hot days mean more fans and AC.')}</Why>
          <PlaceSearch value={f.place} onChange={v => set('place', v)} />
        </>}
        {step === 2 && <>
          <h2>{t('Which days do you want to see?')}</h2>
          <div className="chips" role="group" aria-label="Days">
            <button type="button" className="chip" aria-pressed={!f.custom && f.start === TODAY && Number(f.days) === 7} onClick={() => setF(s => ({ ...s, custom: false, start: TODAY, days: 7 }))}>{t('The next 7 days')}</button>
            <button type="button" className="chip" aria-pressed={!f.custom && f.start === TODAY && Number(f.days) === 14} onClick={() => setF(s => ({ ...s, custom: false, start: TODAY, days: 14 }))}>{t('The next 14 days')}</button>
            <button type="button" className="chip" aria-pressed={!!f.custom} onClick={() => set('custom', true)}>{t('Other dates')}</button>
          </div>
          {campus && <StudentsField id="students" label="How full will it be on these days?" value={f.students} presets={presets}
            hint="Fewer students means less light, fans, AC and computers. At IIIT-Delhi, half the students meant about 28% less electricity." onChange={v => set('students', v)} />}
          {f.custom && <div className="row2 rise">
            <label className="field"><span>First day</span><input id="start" type="date" value={f.start} min={addDays(TODAY, -90)} max={addDays(TODAY, 14)} onChange={e => set('start', e.target.value)} />
              <small>A past date works too: you can then compare the forecast with your meter.</small></label>
            <label className="field"><span>Number of days: <b>{f.days}</b></span><input id="days" type="range" min="1" max="14" value={f.days} onChange={e => set('days', e.target.value)} />
              <small>Up to 14 days, and no more than 15 days from today.</small></label>
          </div>}
        </>}
        {step === 3 && <>
          <h2>{t('Do you know how much it used recently?')}</h2>
          <Why>{t('Optional, but it helps the most. Every building is run differently, and your own numbers tell us how yours is run.')}</Why>
          <div className="opt-cards" role="radiogroup" aria-label="Your usage">
            <button type="button" role="radio" aria-checked={f.extra === 'bill'} className="choice" onClick={() => set('extra', 'bill')}>
              <Icon name="bill" size={22} /><b>{t('I have last month’s bill')}</b><span className="mute">{t('Two numbers from the bill. About 4 times closer.')}</span></button>
            <button type="button" role="radio" aria-checked={f.extra === 'readings'} className="choice" onClick={() => set('extra', 'readings')}>
              <Icon name="clock" size={22} /><b>{t('I have daily meter readings')}</b><span className="mute">{t('2 to 4 weeks of daily units. The closest.')}</span></button>
            <button type="button" role="radio" aria-checked={f.extra === 'none'} className="choice" onClick={() => set('extra', 'none')}>
              <Icon name="info" size={22} /><b>{t('No, skip this')}</b><span className="mute">{t('You’ll get the typical use for buildings like yours.')}</span></button>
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
          {f.extra === 'bill' && <BillReader amount={false} oldest={addDays(TODAY, -92)} latest={addDays(TODAY, -1)}
            onUse={r => { setF(s => ({ ...s, ...(r.units != null && { kwh: String(r.units) }), ...(r.start && { bs: r.start, be: r.end }) })); setFilled({ kwh: r.units != null, bs: !!r.start, be: !!r.start }) }} />}
          {f.extra === 'bill' && <div className="row3 top">
            <label className="field"><span>{t('Units used (kWh)')}</span><input id="kwh" className={filled.kwh ? 'from-bill' : undefined} type="number" min="0" step="any" inputMode="decimal" value={f.kwh} onChange={e => set('kwh', e.target.value)} />
              <small>On the bill: “units consumed” or “total units”. 1 unit = 1 kWh.</small></label>
            <label className="field"><span>Bill period: from</span><input id="bs" className={filled.bs ? 'from-bill' : undefined} type="date" value={f.bs} min={addDays(TODAY, -92)} max={addDays(TODAY, -1)} onChange={e => set('bs', e.target.value)} /></label>
            <label className="field"><span>to</span><input id="be" className={filled.be ? 'from-bill' : undefined} type="date" value={f.be} min={addDays(TODAY, -92)} max={addDays(TODAY, -1)} onChange={e => set('be', e.target.value)} />
              <small>7 to 62 days, ending in the last 3 months.</small></label>
          </div>}
          {campus && f.extra !== 'none' && <StudentsField id="bill-students" label={f.extra === 'bill' ? 'How full was it during the bill period?' : 'How full was it on those days?'}
            value={f.billStudents} presets={presets} hint="So a bill from a full term isn’t used as-is for the holidays, or the other way round." onChange={v => set('billStudents', v)} />}
          {f.extra === 'bill' && <UnitsWarning units={f.kwh} days={f.bs && f.be ? Math.round((new Date(f.be) - new Date(f.bs)) / 864e5) + 1 : 0} home={f.category === 'Home'} area={f.area} />}
        </>}
        {step === 3 && <div className="review"><Icon name="check" size={18} /><span><b>{t('Ready:')}</b> {t.lang === 'hi'
          ? `${f.place ? `${f.place.label.split(',')[0]} में ` : ''}${f.category === 'Home' ? 'घर' : f.category ? `${catHi[f.category] || f.category} की इमारत` : 'इमारत'}${f.area ? `, ${fmt(f.area)} m²` : ''}, ${new Date(f.start + 'T00:00:00').toLocaleDateString('hi-IN', { day: 'numeric', month: 'short' })} से ${Number(f.days)} दिन${f.extra === 'bill' ? ', आपके बिल के साथ' : f.extra === 'readings' ? ', आपकी रोज़ की रीडिंग के साथ' : ''}।`
          : `${f.category ? (f.category === 'Home' ? 'a home' : f.category === 'Other' ? 'a building' : `${/^[aeiou]/i.test(f.category) ? 'an' : 'a'} ${f.category.toLowerCase()} building`) : 'a building'}${f.area ? ` of ${fmt(f.area)} m²` : ''}${f.place ? ` in ${f.place.label.split(',')[0]}` : ''}, ${Number(f.days)} ${Number(f.days) === 1 ? 'day' : 'days'} from ${new Date(f.start + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${f.extra === 'bill' ? ', using your bill' : f.extra === 'readings' ? ', using your daily readings' : ''}.`}</span></div>}
        </StepSlide>
        {(stepErr || run.err) && <p className="err" role="alert">{stepErr || run.err}</p>}
        <div className="step-nav">
          {step > 0 ? <button className="btn ghost" onClick={() => { setStepErr(''); setStep(s => s - 1) }}><Icon name="back" /> {t('Back')}</button> : <span />}
          {step < 3 ? <button className="btn primary" onClick={next}>{t('Continue')}</button> : <button className="btn primary big" onClick={submit}><Icon name="bolt" /> {t('Show my forecast')}</button>}
        </div>
      </div>
      <FormAside onEdit={i => { setStepErr(''); setStep(i) }}
        rows={[
          { label: 'Building', step: 0, value: f.category ? `${t.lang === 'hi' ? (catHi[f.category] || f.category) : f.category}${Number(f.area) >= 10 ? `, ${fmt(f.area)} m²` : ''}` : '' },
          { label: 'Place', step: 1, value: f.place ? f.place.label.split(',')[0] : '' },
          { label: 'Days', step: 2, value: step >= 2 ? `${Number(f.days)} ${t('days from')} ${new Date(f.start + 'T00:00:00').toLocaleDateString(t.lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' })}` : '' },
          { label: 'Your usage', step: 3, value: step >= 3 ? (f.extra === 'bill' ? t('Last month’s bill') : f.extra === 'readings' ? t('Daily readings') : t('Skipped')) : '' },
        ]}
        tip={TIPS[step]}
        gets={['Units for each day, with a likely range', 'The busiest day and hour', 'The cost in ₹ once you add your rate']} />
      </div>
    </div>
  )
}
