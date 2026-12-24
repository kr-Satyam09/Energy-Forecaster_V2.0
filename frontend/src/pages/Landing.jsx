import React, { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import Tour, { tourSeen } from '../components/Tour.jsx'
import { useT } from '../i18n.js'
import FlowMap from '../components/FlowMap.jsx'
import Meter from '../components/Meter.jsx'
import ParticleField from '../components/ParticleField.jsx'
import Watt from '../components/Watt.jsx'
import { Icon, Logo, LangButton, ThemeButton } from '../components/ui.jsx'

// Example office in the demo map. Ranges are the trained model's real Office figures.
const WEEK = [1080, 1110, 1095, 1120, 1060, 640, 560]
const DEMO_INPUTS = [
  { id: 'type', label: 'Building type', value: 'Office', feeds: 'both' },
  { id: 'area', label: 'Floor area', value: '2,500 m²', feeds: 'level' },
  { id: 'wx', label: 'Weather, 7 days', value: 'Dehradun', feeds: 'shape' },
  { id: 'cal', label: 'Day of week', value: 'Mon to Sun', feeds: 'shape' },
  { id: 'bill', label: 'Recent bill (optional)', value: '31,200 kWh', feeds: 'level', optional: true },
]

/* One click into the real app with a temporary account: no email, no password, deleted after 24 hours.
   First-time visitors see the one-minute guide first; its last button starts the demo. */
export function DemoButton({ className = 'btn ghost big', children = 'Try the demo, no sign-up' }) {
  const t = useT()
  const { startDemo } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [tour, setTour] = useState(false)
  const go = async () => {
    setTour(false); setBusy(true); setErr('')
    try { await startDemo(); nav('/app') } catch (e) { setErr(e.message); setBusy(false) }
  }
  return <>
    <button type="button" className={className} onClick={() => (tourSeen() ? go() : setTour(true))} disabled={busy}><Icon name="bolt" /> {busy ? t('Opening the demo…') : t(children)}</button>
    {err && <p className="err demo-err" role="alert">{err}</p>}
    <Tour open={tour} onClose={() => setTour(false)} finish={{ label: 'Start the demo', run: go }} />
  </>
}

/* "How it works": the same guide, any time. */
export function TourButton({ className = 'btn quiet', children = 'How it works (1 minute)' }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}><Icon name="help" /> {typeof children === 'string' ? t(children) : children}</button>
    <Tour open={open} onClose={() => setOpen(false)} />
  </>
}

export function PublicNav() {
  const t = useT()
  return (
    <header className="pnav">
      <Link to="/" className="side-logo"><Logo /><span>Energy Forecaster</span></Link>
      <nav>
        <a href="/#how" className="hide-sm">{t('How it works')}</a>
        <Link to="/privacy" className="hide-sm">{t('Privacy')}</Link>
        <LangButton className="langbtn" />
        <ThemeButton />
        <Link to="/login" className="btn ghost">{t('Sign in')}</Link>
        <Link to="/register" className="btn primary hide-xs">{t('Create free account')}</Link>
      </nav>
    </header>
  )
}

export function Footer() {
  const t = useT()
  return (
    <footer className="pfoot">
      <div className="pfoot-brand">
        <Link to="/" className="side-logo"><Logo /><span>Energy Forecaster</span></Link>
        <p className="mute">{t('Free and non-commercial. A student portfolio project: no ads, no payments, ever.')}</p>
      </div>
      <div>
        <h3>{t('Data we stand on')}</h3>
        <p className="mute">Weather: <a href="https://open-meteo.com">Open-Meteo.com</a> (CC BY 4.0)</p>
        <p className="mute">Buildings: Building Data Genome 2 (Miller et al., 2020)</p>
        <p className="mute">Indian tests: I-BLEND, IIIT-Delhi; eMARC home bills</p>
      </div>
      <div>
        <h3>{t('More')}</h3>
        <p><Link to="/privacy">{t('Privacy')}</Link></p>
        <p><a href="https://github.com/kr-Satyam09/Energy-Forecaster_V2.0">{t('Source code on GitHub')}</a></p>
      </div>
    </footer>
  )
}

/* Who it is for: one tab per kind of person, each with what they actually get. */
const AUDIENCE = [
  { id: 'campus', icon: 'building', tab: 'School or college',
    lead: 'Exam weeks, hostels, hot afternoons. See which days will be heavy before they arrive.',
    gets: ['Units for each of the next 14 days, per building', 'The busiest day and the busiest hour', 'The likely bill in ₹ at your rate'],
    ex: { kind: 'bars', labels: 'MTWTFSS'.split(''), a: [980, 1010, 1040, 1100, 1020, 610, 540], peak: 3,
      cap: 'Example: a college block over one week. Thursday is the busiest day; the weekend is quiet.' } },
  { id: 'shop', icon: 'bolt', tab: 'Shop or office',
    lead: 'Know next week’s units and the cost, and check the forecast against your meter afterwards.',
    gets: ['A forecast for your own building once you add a bill', 'Forecast vs actual, day by day', 'A printable report for the owner or the accounts'],
    ex: { kind: 'pair', labels: 'MTWTFSS'.split(''), a: [320, 335, 310, 340, 360, 390, 280], b: [305, 342, 322, 331, 371, 402, 268],
      cap: 'Example: a shop’s forecast (bars) against what the meter read (dots) after the week passed.' } },
  { id: 'plan', icon: 'plan', tab: 'Planning a building',
    lead: 'Opening a school, clinic or shop? See a year of electricity, month by month, before you sign the lease.',
    gets: ['Units for every month, from last year’s weather', 'A high month and a normal month, so you can budget', 'Appliances by size and BEE star rating, with running cost'],
    ex: { kind: 'bars', labels: 'JFMAMJJASOND'.split(''), a: [14, 14, 17, 22, 27, 28, 24, 23, 22, 19, 15, 14], peak: 5,
      cap: 'Example: a year for a new building in a hot city. Summer months run about twice the winter ones.' } },
  { id: 'home', icon: 'home', tab: 'My home',
    lead: 'Is my bill normal? Compare it with real Indian homes like yours, for the same season.',
    gets: ['Units for each of the next 14 days, from your rooms and the weather', 'Low, normal or high, compared with 116 real homes', 'What an AC, geyser or fridge adds to the bill'],
    ex: { kind: 'scale', at: 0.58, cap: 'Example: a home with an AC, in summer. Its bill sits in the normal band for homes like it.' } },
]

/* A small picture of what each kind of person will see. Figures are examples and say so. */
function Preview({ ex }) {
  const t = useT()
  if (ex.kind === 'scale') return (
    <figure className="pv">
      <div className="pv-scale" aria-hidden="true">
        <span className="z lo">{t('Low')}</span><span className="z ok">{t('Normal')}</span><span className="z hi1">{t('A bit high')}</span><span className="z hi2">{t('High')}</span>
        <i style={{ left: `${ex.at * 100}%` }} />
      </div>
      <figcaption className="mute small">{t(ex.cap)}</figcaption>
    </figure>)
  const max = Math.max(...ex.a, ...(ex.b || [])) * 1.1
  return (
    <figure className="pv">
      <div className={'pv-bars' + (ex.kind === 'pair' ? ' pair' : '')} aria-hidden="true" style={{ gridTemplateColumns: `repeat(${ex.a.length},minmax(0,1fr))` }}>
        {ex.a.map((v, i) => (
          <span key={i} className="pv-col">
            <span className="pv-track">
              <span className={'pv-bar' + (i === ex.peak ? ' peak' : '')} style={{ height: `${v / max * 100}%`, animationDelay: `${i * 35}ms` }} />
              {ex.b && <span className="pv-dot" style={{ bottom: `${ex.b[i] / max * 100}%` }} />}
            </span>
            <small>{ex.labels[i]}</small>
          </span>))}
      </div>
      <figcaption className="mute small">{t(ex.cap)}</figcaption>
    </figure>)
}

function Audience() {
  const t = useT()
  const [on, setOn] = useState('campus')
  const a = AUDIENCE.find(x => x.id === on)
  return (
    <section className="band who" aria-labelledby="who-h">
      <h2 id="who-h">{t('Who it’s for')}</h2>
      <div className="who-tabs" role="tablist" aria-label={t('Who it’s for')}>
        {AUDIENCE.map(x => (
          <button key={x.id} id={`tab-${x.id}`} type="button" role="tab" aria-selected={on === x.id} aria-controls="who-panel"
            tabIndex={on === x.id ? 0 : -1} className="who-tab" onClick={() => setOn(x.id)}
            onKeyDown={e => {
              const i = AUDIENCE.findIndex(y => y.id === on)
              const j = e.key === 'ArrowRight' ? (i + 1) % AUDIENCE.length : e.key === 'ArrowLeft' ? (i + AUDIENCE.length - 1) % AUDIENCE.length : -1
              if (j >= 0) { setOn(AUDIENCE[j].id); document.getElementById(`tab-${AUDIENCE[j].id}`)?.focus() }
            }}>
            <Icon name={x.icon} /> {t(x.tab)}
          </button>))}
      </div>
      <div className="who-panel" id="who-panel" role="tabpanel" aria-labelledby={`tab-${a.id}`} key={a.id}>
        <div className="who-text">
          <p className="who-lead">{t(a.lead)}</p>
          <ul className="checks">{a.gets.map(g => <li key={g}><Icon name="check" /> {t(g)}</li>)}</ul>
        </div>
        <Preview ex={a.ex} />
      </div>
    </section>
  )
}

/* How close is it: measured on buildings the model never saw. Lower is better. */
const ACC = [
  { set: 'Tested on 1,489 buildings worldwide (BDG2)', rows: [['Nothing but type and size', 58.3], ['With last month’s bill', 12.9], ['With 2 to 4 weeks of meter readings', 11.1]] },
  { set: 'Tested on 7 IIIT-Delhi campus buildings', rows: [['With last month’s bill', 14.8], ['With 2 to 4 weeks of meter readings', 12.6]] },
]
function useInView() {          // true once the element has scrolled into view (for the bars to fill)
  const ref = React.useRef(null)
  const [seen, setSeen] = useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return [ref, seen]
}

function Accuracy() {
  const t = useT()
  const [ref, seen] = useInView()
  return (
    <section ref={ref} className={'band acc' + (seen ? ' in' : '')} aria-labelledby="acc-h">
      <div className="acc-copy">
        <h2 id="acc-h">{t('How close is it?')}</h2>
        <p className="mute">{t('Daily error: how far off a typical day is, on buildings the model never saw while learning. Lower is better. A week’s total is usually much closer than a single day.')}</p>
        <p className="mute">{t('Without your own numbers, the model only knows what buildings like yours usually use, and similar buildings differ a lot. That is why every forecast shows a range, and why your bill matters most.')}</p>
      </div>
      <div className="acc-sets">
        {ACC.map(g => (
          <div key={g.set} className="acc-set">
            <h3>{t(g.set)}</h3>
            {g.rows.map(([k, v]) => (
              <div key={k} className="acc-row">
                <span>{t(k)}</span>
                <span className="acc-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, v / 60 * 100)}%` }} className={v > 30 ? 'wide' : ''} /></span>
                <b>{v.toLocaleString('en-IN')}%</b>
              </div>))}
          </div>))}
      </div>
    </section>
  )
}

const FAQ = [
  ['Is it really free?', 'Yes. It is a non-commercial student project. There are no ads and no payments, and there never will be.'],
  ['I don’t know my floor area.', 'You don’t need it. Just count the rooms: bedrooms, hall, kitchen, bathroom, or classrooms and labs for a school. We work out the area, walls and corridors included.'],
  ['Does it work for homes?', 'Yes. Choose “Home”, count your rooms and say whether you have an AC or a geyser. The home forecast learned from 139 real Indian homes and flats. The bill check and the appliance planner work for homes too.'],
  ['Why does it show a range?', 'Nobody can know the future exactly. The range is where the real number should land about 8 times out of 10. Adding your bill makes it much narrower.'],
  ['What do you keep about me?', 'Your email, your forecasts and their inputs, so you can see your history. Places are rounded to about 100 m. Your electricity rates stay in your browser. You can download or delete everything from Settings.'],
  ['Where does the weather come from?', 'Open-Meteo, a free weather service. We look up the forecast for your city automatically, so you never type a temperature.'],
]
function Faq() {
  const t = useT()
  return (
    <section className="band faq" aria-labelledby="faq-h">
      <h2 id="faq-h">{t('Questions people ask')}</h2>
      <div className="faq-list">
        {FAQ.map(([q, a]) => <details key={q}><summary>{t(q)}</summary><p className="mute">{t(a)}</p></details>)}
      </div>
    </section>
  )
}

const STEPS = [
  ['Tell us about the building', 'What kind it is, roughly how big, and the city.'],
  ['We read the weather', 'The forecast for each day in that city, fetched for you.'],
  ['The model forecasts each day', 'What a building like yours uses, moved up or down by the weather and the day of the week.'],
  ['Add your bill to sharpen it', 'Last month’s units tell the model how your building actually runs.'],
]

export default function Landing() {
  const t = useT()
  const [bill, setBill] = useState(false)
  const [sig, setSig] = useState({ level: 0.6, warm: 0, pulse: 0 })
  const onSignal = useCallback(s => setSig(p => ({ ...s, pulse: p.pulse + 1 })), [])
  return (
    <div className="landing">
      <section className="hero2">
        <ParticleField className="hero-field" level={sig.level} warm={sig.warm} pulse={sig.pulse} />
        <div className="hero-glow" aria-hidden="true" />
        <PublicNav />
        <div className="hero2-grid">
          <div className="hero2-copy rise">
            <h1>{t('How many units will your building use next week?')}</h1>
            <p className="lede">{t('Pick a city and a kind of building. We read that city’s weather forecast and show the units for each day. Add your own bill, and it becomes a forecast for your building.')}</p>
            <div className="cta">
              <Link to="/register" className="btn primary big">{t('Create a free account')}</Link>
              <DemoButton />
            </div>
            <p className="free">{t('Free and non-commercial: a student portfolio project. The demo needs no email and is deleted after 24 hours.')}</p>
            <TourButton className="btn quiet tour-link" />
          </div>
          <Meter onSignal={onSignal} />
        </div>
      </section>

      <Audience />

      <section className="band how" id="how" aria-labelledby="how-h">
        <div className="how-copy">
          <h2 id="how-h">{t('How it works')}</h2>
          <ol className="steps4">{STEPS.map(([h, p]) => <li key={h}><b>{t(h)}</b><span className="mute">{t(p)}</span></li>)}</ol>
          <div className="switch" role="group" aria-label={t('Bill')}>
            <button aria-pressed={!bill} onClick={() => setBill(false)}>{t('Without a bill')}</button>
            <button aria-pressed={bill} onClick={() => setBill(true)}>{t('With a bill')}</button>
          </div>
        </div>
        <div className="how-map card">
          <FlowMap inputs={DEMO_INPUTS} bill={bill}
            level={bill ? { title: 'Your building’s level', sub: 'Set by your bill' } : { title: 'Typical for offices', sub: 'Similar buildings vary a lot' }}
            outSub={bill ? 'Week: 5,500 to 7,900 kWh' : 'Week: 2,300 to 12,200 kWh'}
            chart={{ values: WEEK.map(v => v * (bill ? 1 : 0.8)), lo: bill ? 0.82 : 0.44, hi: bill ? 1.19 : 2.28, labels: 'MTWTFSS'.split('') }}
            label="Inputs flow into a level and a weather pattern, which combine into a daily forecast" />
          <p className="mute small">{t('Example: a 2,500 m² office in Dehradun.')}</p>
        </div>
      </section>

      <Accuracy />
      <Faq />

      <section className="band final">
        <Watt mood="cheer" size={84} />
        <h2>{t('Ready to try it on your building?')}</h2>
        <div className="cta center"><Link to="/register" className="btn primary big">{t('Create a free account')}</Link><DemoButton /></div>
      </section>
      <Footer />
    </div>
  )
}
