import { useState } from 'react'
import { api, fmt } from '../api.js'
import { useT } from '../i18n.js'
import Watt from './Watt.jsx'
import { DailyChart, PlaceSearch } from './ui.jsx'
import { DemoButton } from '../pages/Landing.jsx'

// "Try it now": a typical 1,000 m² office in a city the visitor picks, next 7 days, live weather.
// Nothing is saved and no account is needed. The numbers are clearly labelled as typical.
const CITIES = [
  { label: 'Dehradun', hi: 'देहरादून', lat: 30.3165, lon: 78.0322 },
  { label: 'Delhi', hi: 'दिल्ली', lat: 28.6139, lon: 77.2090 },
  { label: 'Mumbai', hi: 'मुंबई', lat: 19.0760, lon: 72.8777 },
  { label: 'Chennai', hi: 'चेन्नई', lat: 13.0827, lon: 80.2707 },
  { label: 'Bengaluru', hi: 'बेंगलुरु', lat: 12.9716, lon: 77.5946 },
]
const day = (d, hi) => new Date(d + 'T00:00:00').toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { weekday: 'long' })

export default function Teaser() {
  const t = useT()
  const hi = t.lang === 'hi'
  const [place, setPlace] = useState(null)
  const [other, setOther] = useState(false)
  const [state, setState] = useState({ busy: false, err: '', r: null })

  const run = async p => {
    setPlace(p)
    setState({ busy: true, err: '', r: null })
    try { setState({ busy: false, err: '', r: await api(`/api/teaser?lat=${p.lat}&lon=${p.lon}`) }) }
    catch (e) { setState({ busy: false, err: e.message, r: null }) }
  }
  const { busy, err, r } = state
  const name = place ? (hi && place.hi) || place.label.split(',')[0] : ''
  const warm = r && r.days.reduce((a, b) => (b.temp_max > a.temp_max ? b : a))
  const mood = busy ? 'think' : err ? 'sad' : r ? (warm.temp_max >= 35 ? 'hot' : 'happy') : 'look'

  return (
    <section className="band teaser" id="try" aria-labelledby="try-h">
      <div className="teaser-copy">
        <h2 id="try-h">{t('Try it now, no sign-up')}</h2>
        <p className="mute">{t('Pick a city. We forecast a typical 1,000 m² office there for the next 7 days, using that city’s live weather.')}</p>
        <div className="city-chips" role="group" aria-label={t('Pick a city')}>
          {CITIES.map(c => (
            <button key={c.label} type="button" className="chip" aria-pressed={place?.label === c.label}
              onClick={() => { setOther(false); run(c) }} disabled={busy}>{hi ? c.hi : c.label}</button>))}
          <button type="button" className="chip" aria-pressed={other} onClick={() => setOther(o => !o)}>{t('Another city')}</button>
        </div>
        {other && <div className="teaser-search"><PlaceSearch value={place?.lat && !CITIES.some(c => c.label === place.label) ? place : null} onChange={run} /></div>}
      </div>

      <div className="teaser-out card" aria-live="polite" aria-busy={busy}>
        <div className="teaser-watt"><Watt mood={mood} size={64} /></div>
        {!place && <p className="mute teaser-empty">{t('Your 7-day forecast will appear here.')}</p>}
        {busy && <div className="skel teaser-wait" aria-label={t('Loading')}><div style={{ height: '3.2rem' }} /><div style={{ height: '13rem' }} /></div>}
        {err && <p className="err">{err}</p>}
        {r && <div className="teaser-result reveal">
          <p className="teaser-line">{hi
            ? <>{name} में 1,000 m² का एक आम दफ़्तर अगले 7 दिनों में लगभग <b>{fmt(r.total_kwh)} यूनिट</b> बिजली लेगा (शायद {fmt(r.total_low)} से {fmt(r.total_high)} के बीच)। सबसे गर्म दिन {day(warm.date, true)}, {Math.round(warm.temp_max)} °C।</>
            : <>A typical 1,000 m² office in {name} would use about <b>{fmt(r.total_kwh)} kWh</b> over the next 7 days (likely {fmt(r.total_low)} to {fmt(r.total_high)}). Warmest day: {day(warm.date)}, {Math.round(warm.temp_max)} °C.</>}
          </p>
          <DailyChart days={r.days} />
          <p className="mute small">{t('These are typical figures, not your building. Add your own building’s details and a bill to get a much closer forecast.')} {r.weather_attribution}</p>
          <div className="cta"><DemoButton className="btn primary">Try it on my building</DemoButton></div>
        </div>}
      </div>
    </section>
  )
}
