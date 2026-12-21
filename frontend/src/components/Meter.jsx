import { useEffect, useRef, useState } from 'react'
import { api, fmt } from '../api.js'
import { useT } from '../i18n.js'
import Watt from './Watt.jsx'
import { PlaceSearch } from './ui.jsx'

/* The landing page's hero: an electricity meter you can try without an account.
   Pick a city and a kind of building; the meter's display shows the units for the next 7 days,
   and the bars underneath work like the usage history printed on an Indian electricity bill.
   Tap a bar to read that day on the display. Figures are for a typical building and say so. */

export const CITIES = [
  { label: 'Dehradun', hi: 'देहरादून', lat: 30.3165, lon: 78.0322 },
  { label: 'Delhi', hi: 'दिल्ली', lat: 28.6139, lon: 77.2090 },
  { label: 'Mumbai', hi: 'मुंबई', lat: 19.0760, lon: 72.8777 },
  { label: 'Chennai', hi: 'चेन्नई', lat: 13.0827, lon: 80.2707 },
  { label: 'Kolkata', hi: 'कोलकाता', lat: 22.5726, lon: 88.3639 },
]
export const KINDS = [
  { id: 'office', label: 'Office', hi: 'दफ़्तर', what: 'office' },
  { id: 'school', label: 'School', hi: 'स्कूल', what: 'school' },
  { id: 'shop', label: 'Shop', hi: 'दुकान', what: 'shop' },
  { id: 'clinic', label: 'Clinic', hi: 'क्लिनिक', what: 'clinic' },
  { id: 'hostel', label: 'Hostel', hi: 'हॉस्टल', what: 'hostel' },
]

/* ---------- seven-segment digits, drawn (no font needed) ---------- */
const T = 7, G = 1.4
const hseg = (y, x1 = 4, x2 = 36) => `${x1 + G},${y} ${x1 + G + T / 2},${y - T / 2} ${x2 - G - T / 2},${y - T / 2} ${x2 - G},${y} ${x2 - G - T / 2},${y + T / 2} ${x1 + G + T / 2},${y + T / 2}`
const vseg = (x, y1, y2) => `${x},${y1 + G} ${x + T / 2},${y1 + G + T / 2} ${x + T / 2},${y2 - G - T / 2} ${x},${y2 - G} ${x - T / 2},${y2 - G - T / 2} ${x - T / 2},${y1 + G + T / 2}`
const SEG = { a: hseg(4), g: hseg(36), d: hseg(68), f: vseg(4, 4, 36), b: vseg(36, 4, 36), e: vseg(4, 36, 68), c: vseg(36, 36, 68) }
const ON = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' }

export function SevenSeg({ text, digits = 5, label }) {
  const raw = String(text)
  digits = Math.max(digits, raw.length)
  const s = raw.padStart(digits, ' ')
  return (
    <svg className="seg" viewBox={`0 0 ${digits * 48} 72`} role="img" aria-label={label}>
      <g transform="skewX(-6) translate(6 0)">
        {[...s].map((ch, i) => (
          <g key={i} transform={`translate(${i * 48} 0)`}>
            {Object.entries(SEG).map(([k, p]) => <polygon key={k} points={p} className={(ON[ch] || '').includes(k) ? 'on' : 'off'} />)}
          </g>
        ))}
      </g>
    </svg>
  )
}

const cache = new Map()
const day = (d, hi, style = 'short') => new Date(d + 'T00:00:00').toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { weekday: style })
const date = (d, hi) => new Date(d + 'T00:00:00').toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' })

export default function Meter({ onSignal }) {
  const t = useT()
  const hi = t.lang === 'hi'
  const [place, setPlace] = useState(CITIES[0])
  const [kind, setKind] = useState('office')
  const [other, setOther] = useState(false)
  const [st, setSt] = useState({ busy: true, err: '', r: null })
  const [sel, setSel] = useState(null)        // index of the tapped day, or null for the week
  const seq = useRef(0)

  useEffect(() => {
    const key = `${place.lat},${place.lon},${kind}`
    const n = ++seq.current
    setSel(null)
    if (cache.has(key)) { setSt({ busy: false, err: '', r: cache.get(key) }); return }
    setSt(s => ({ ...s, busy: true, err: '' }))
    api(`/api/teaser?lat=${place.lat}&lon=${place.lon}&type=${kind}`)
      .then(r => { cache.set(key, r); if (n === seq.current) setSt({ busy: false, err: '', r }) })
      .catch(e => { if (n === seq.current) setSt({ busy: false, err: e.message, r: null }) })
  }, [place, kind])

  const { busy, err, r } = st
  const k = KINDS.find(x => x.id === kind)
  const name = (hi && place.hi) || place.label.split(',')[0]
  const d = r && sel != null ? r.days[sel] : null
  const shown = r ? Math.round(d ? d.kwh : r.total_kwh) : null
  const max = r ? 1.6 * Math.max(...r.days.map(x => x.kwh)) : 1   // the likely range may run off the top: it is wide without a bill
  const hot = r && Math.max(...r.days.map(x => x.temp_max)) >= 35
  const mood = busy ? 'think' : err ? 'sad' : hot ? 'hot' : 'happy'

  // Tell the landscape behind the meter what it shows: how heavy, how hot. Each new reading sends a pulse.
  useEffect(() => {
    if (!r || !onSignal) return
    const peak = Math.max(...r.days.map(x => x.kwh))
    const per = r.total_kwh / r.floor_area_m2 / 7                      // kWh per m² per day
    const level = d ? 0.35 + 0.65 * (d.kwh / peak) : Math.min(1, 0.35 + per * 0.9)
    const tmax = d ? d.temp_max : Math.max(...r.days.map(x => x.temp_max))
    onSignal({ level, warm: Math.min(1, Math.max(0, (tmax - 24) / 14)) })
  }, [r, d, onSignal])

  return (
    <div className="meter" aria-busy={busy}>
      <div className="meter-watt" aria-hidden="true"><Watt mood={mood} size={70} /></div>
      {r && !busy && (() => {
        const big = r.days.reduce((a, b) => (b.kwh > a.kwh ? b : a)), warmest = r.days.reduce((a, b) => (b.temp_max > a.temp_max ? b : a))
        return <>
          <div className="mfloat fa" aria-hidden="true" key={`a${big.date}${kind}`}><span className="dot amber" />{t('Busiest day')}<b>{day(big.date, hi, 'long')}, {fmt(big.kwh)} kWh</b></div>
          <div className="mfloat fb" aria-hidden="true" key={`b${warmest.date}${kind}`}><span className="dot cyan" />{t('Warmest day')}<b>{day(warmest.date, hi, 'long')}, {Math.round(warmest.temp_max)} °C</b></div>
        </>
      })()}
      <div className="meter-pick">
        <div className="meter-row" role="group" aria-label={t('City')}>
          {CITIES.map(c => (
            <button key={c.label} type="button" className="mchip" aria-pressed={!other && place.label === c.label}
              onClick={() => { setOther(false); setPlace(c) }}>{hi ? c.hi : c.label}</button>))}
          <button type="button" className="mchip" aria-pressed={other} aria-expanded={other} onClick={() => setOther(o => !o)}>{t('Other city')}</button>
        </div>
        {other && <div className="meter-search"><PlaceSearch value={CITIES.includes(place) ? null : place} onChange={p => p && setPlace(p)} /></div>}
        <div className="meter-row kinds" role="group" aria-label={t('Kind of building')}>
          {KINDS.map(x => <button key={x.id} type="button" className="mkind" aria-pressed={kind === x.id} onClick={() => setKind(x.id)}>{hi ? x.hi : x.label}</button>)}
        </div>
      </div>

      <div className={'lcd' + (busy ? ' busy' : '')} aria-live="polite">
        <div className="lcd-top">
          <span>{d ? `${day(d.date, hi, 'long')}, ${date(d.date, hi)}` : t('Next 7 days')}</span>
          <span>{d ? `${t('up to')} ${Math.round(d.temp_max)} °C` : name}</span>
        </div>
        <div className="lcd-main">
          <SevenSeg text={busy || err || shown == null ? '----' : shown} digits={5}
            label={shown == null ? t('Loading') : `${fmt(shown)} kWh`} />
          <span className="lcd-unit">kWh</span>
        </div>
        <div className="lcd-bot">
          {err ? <span>{err}</span> : r ? <span>{t('Likely')} {fmt(d ? d.low : r.total_low)} {t('to')} {fmt(d ? d.high : r.total_high)} kWh</span> : <span>{t('Reading the weather…')}</span>}
        </div>
      </div>

      <div className="mbars" role="group" aria-label={t('Tap a day to see it on the display')}>
        {(r ? r.days : Array.from({ length: 7 }, () => null)).map((x, i) => (
          <button key={i} type="button" className="mbar" aria-pressed={sel === i} disabled={!x}
            onClick={() => setSel(s => (s === i ? null : i))}>
            <span className="mbar-track">
              {x && <span className="mbar-range" style={{ bottom: `${(x.low / max) * 100}%`, height: `${Math.min(100 - (x.low / max) * 100, ((x.high - x.low) / max) * 100)}%` }} />}
              <span className="mbar-fill" style={{ height: x ? `${(x.kwh / max) * 100}%` : '8%', transitionDelay: `${i * 40}ms` }} />
            </span>
            <span className="mbar-day">{x ? day(x.date, hi) : ' '}</span>
            <span className="mbar-temp">{x ? `${Math.round(x.temp_max)}°` : ' '}</span>
            {x && <span className="sr-only">, {fmt(x.kwh)} kWh</span>}
          </button>))}
      </div>

      <p className="meter-note">{hi
        ? <>{name} में {r && !busy ? fmt(r.floor_area_m2) : '…'} m² का एक आम {k.hi}, वहाँ के ताज़ा मौसम के साथ। असली इमारतें बहुत अलग होती हैं: अपना बिल डालें तो अनुमान लगभग 4 गुना सटीक होगा।</>
        : <>A typical {r && !busy ? fmt(r.floor_area_m2) : '…'} m² {k.what} in {name}, with that city’s live weather. Real buildings vary a lot: add your own bill and it gets about 4 times closer.</>}
      </p>
    </div>
  )
}
