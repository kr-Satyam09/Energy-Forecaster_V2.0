import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import Tour, { tourSeen } from '../components/Tour.jsx'
import { useT } from '../i18n.js'
import ParticleField from '../components/ParticleField.jsx'
import FlowMap from '../components/FlowMap.jsx'
import Teaser from '../components/Teaser.jsx'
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
  return (
    <footer className="pfoot">
      <div>
        <p><b>Energy Forecaster v2</b></p>
        <p className="mute">Free and non-commercial. A student portfolio project: no payments, ever.</p>
      </div>
      <div className="mute">
        <p>Weather data by <a href="https://open-meteo.com">Open-Meteo.com</a> (CC BY 4.0).</p>
        <p>Building data: Building Data Genome 2 (Miller et al., 2020). <Link to="/privacy">Privacy</Link></p>
      </div>
    </footer>
  )
}

export default function Landing() {
  const t = useT()
  const [bill, setBill] = useState(false)
  return (
    <div className="landing">
      <section className="hero">
        <ParticleField className="hero-field" />
        <div className="hero-glow" aria-hidden="true" />
        <PublicNav />
        <div className="hero-copy rise">
          <h1>{t('Know your building’s electricity before the bill arrives')}</h1>
          <p className="lede">{t('Daily forecasts for schools, offices, shops and other buildings, using live weather for your city. Planning a new building? Get a yearly estimate too.')}</p>
          <div className="cta">
            <Link to="/register" className="btn primary big">{t('Create a free account')}</Link>
            <DemoButton />
          </div>
          <p className="free">{t('Free and non-commercial: a student portfolio project. The demo needs no email and is deleted after 24 hours.')}</p>
          <TourButton className="btn quiet tour-link" />
        </div>
        <div className="floaters" aria-hidden="true">
          <div className="floater f1"><span className="dot amber" />Office, Dehradun<b>1,040 kWh tomorrow</b></div>
          <div className="floater f2"><span className="dot cyan" />With your bill<b>error about 13%</b></div>
          <div className="floater f3"><span className="dot amber" />New school, Pune<b>about 260 MWh a year</b></div>
        </div>
        <p className="sample-note">Figures above are examples.</p>
      </section>

      <Teaser />

      <section className="band how" id="how">
        <div className="how-copy">
          <h2>Watch a forecast being made</h2>
          <p className="mute">Your building type, size, the city’s weather and the day of the week flow into two parts: how much a building like yours uses, and how each day moves around that. Connect a recent bill and the range narrows to your building.</p>
          <div className="switch" role="group" aria-label="Bill">
            <button aria-pressed={!bill} onClick={() => setBill(false)}>Without a bill</button>
            <button aria-pressed={bill} onClick={() => setBill(true)}>With a bill</button>
          </div>
          <p className="how-err">Typical daily error <b>{bill ? 'about 13%' : 'about 58%'}</b>, measured on buildings the model never saw.{bill ? ' The total for a week is usually within about 5%.' : ''}</p>
        </div>
        <div className="how-map card">
          <FlowMap inputs={DEMO_INPUTS} bill={bill}
            level={bill ? { title: 'Your building’s level', sub: 'Set by your bill' } : { title: 'Typical for offices', sub: 'Similar buildings vary a lot' }}
            outSub={bill ? 'Week: 5,500 to 7,900 kWh' : 'Week: 2,300 to 12,200 kWh'}
            chart={{ values: WEEK.map(v => v * (bill ? 1 : 0.8)), lo: bill ? 0.82 : 0.44, hi: bill ? 1.19 : 2.28, labels: 'MTWTFSS'.split('') }}
            label="Inputs flow into a level and a weather pattern, which combine into a daily forecast" />
          <p className="mute small">Example: a 2,500 m² office in Dehradun.</p>
        </div>
      </section>

      <section className="band modes">
        <h2>Two ways to use it</h2>
        <div className="mode-grid">
          <div className="mode card">
            <span className="mode-ic amber"><Icon name="bolt" size={26} /></span>
            <h3>Forecast my building</h3>
            <p className="mute">For a building that already runs. See each of the next 1 to 14 days, with a likely range and the temperature. Add last month’s bill (the “units” on an Indian bill are kWh), or a few weeks of daily meter readings, for a forecast of your own building.</p>
          </div>
          <div className="mode card">
            <span className="mode-ic cyan"><Icon name="plan" size={26} /></span>
            <h3>Plan a new building</h3>
            <p className="mute">Opening a shop, school or gym? Get a yearly estimate month by month, based on last year’s weather in your city. It shows the full typical range, so you can plan for a high month as well as an average one.</p>
          </div>
        </div>
      </section>

      <section className="band figures">
        <div><b>1,489</b><span>real buildings used to train and test the model</span></div>
        <div><b>13%</b><span>typical daily error with last month’s bill</span></div>
        <div><b>5%</b><span>typical error on a week’s total, with a bill or daily readings</span></div>
        <div><b>9</b><span>building types, from schools to warehouses</span></div>
      </section>

      <section className="band cover">
        <div>
          <h2>What it covers, honestly</h2>
          <p className="mute">Every forecast says how sure it is. When your building is outside what the model has seen, you get a clear warning, not a confident wrong number.</p>
        </div>
        <ul className="checks">
          <li><Icon name="check" /> Schools, colleges, offices, libraries, dormitories, gyms, clinics, shops, warehouses</li>
          <li><Icon name="check" /> Live weather for any city, up to 14 days ahead</li>
          <li><Icon name="check" /> Homes and malls: the appliance planner estimates units and the bill from what you will install</li>
          <li><Icon name="check" /> Tested on seven IIIT-Delhi campus buildings: about 15% daily error with a bill, 13% with daily readings</li>
          <li><Icon name="alert" /> Very hot days beyond the training data are flagged. Indian holidays and term dates are not modelled yet</li>
        </ul>
      </section>

      <section className="band final">
        <h2>Ready to try it on your building?</h2>
        <div className="cta center"><Link to="/register" className="btn primary big">Create a free account</Link><DemoButton /></div>
      </section>
      <Footer />
    </div>
  )
}
