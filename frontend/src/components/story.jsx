import React, { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../api.js'
import { periodBill, rupees, yearBills } from '../tariff.js'
import { useTariff } from './insights.jsx'
import Watt from './Watt.jsx'
import { Icon } from './ui.jsx'
import { getPrefs, setPrefs } from '../prefs.js'
import { RATES, canSpeak, chunks, loadVoices, pickVoice, speakAll, speakable, voiceLabel, voicesFor } from '../speech.js'
import { CAT_HI, useT } from '../i18n.js'

/*
 The result in plain words, at the top of every result, with Watt reacting to it.
 Everything here is worked out from the numbers on the page; nothing new is claimed.
*/
const DAY = (d, hi) => new Date(d + 'T00:00:00').toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'short' })
const MONTH_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const HOT_C = 38                  // a day this hot means cooling will push use up

/* What Watt says before the summary, so it sounds like someone telling you, not a page being read. */
const INTRO = {
  forecast: ['Here’s your forecast, in short.', 'आपका अनुमान, संक्षेप में।'],
  check: ['Here’s how the forecast did.', 'देखिए अनुमान कितना सही रहा।'],
  plan: ['Here’s the yearly estimate for your building.', 'आपकी इमारत का सालाना अनुमान यह रहा।'],
  appliance: ['Here’s what your appliances add up to.', 'आपके उपकरणों का कुल हिसाब यह रहा।'],
  bill: ['I’ve looked at your bill. Here’s what I found.', 'मैंने आपका बिल देख लिया। यह रहा नतीजा।'],
}
const SPEED = { normal: 'Normal', fast: 'Faster' }
const voiceId = v => v.voiceURI || v.name

/* Listen: Watt reads the summary out loud, a paragraph at a time, highlighting the part being read.
   The speed and the voice are remembered (per language) on this device. */
function Listen({ title, lines, intro, part, setPart }) {
  const t = useT(), hi = t.lang === 'hi', lang = hi ? 'hi' : 'en'
  const key = hi ? 'voiceHi' : 'voiceEn'
  const [speed, setSpeed] = useState(() => (getPrefs().speechRate === 'fast' ? 'fast' : 'normal'))
  const [chosen, setChosen] = useState(() => getPrefs()[key] || '')
  const [voices, setVoices] = useState([])
  const [state, setState] = useState('idle')          // idle | playing | paused | novoice
  const run = useRef(null)
  const said = [title, ...lines].join('\n')            // a stable key: the words, not the array
  const items = useMemo(() => said.split('\n').flatMap((x, k) =>
    chunks(speakable(k === 0 && intro ? `${intro[hi ? 1 : 0]} ${x}` : x, lang)).map(text => ({ text, part: k }))), [said, lang, intro, hi])
  useEffect(() => () => run.current?.stop(), [])
  useEffect(() => { run.current?.stop(); run.current = null; setState('idle') }, [items])   // language or numbers changed
  useEffect(() => {                                   // voices arrive late in some browsers
    if (!canSpeak()) return undefined
    let live = true
    const ss = window.speechSynthesis
    const load = () => { if (live) setVoices(voicesFor(ss.getVoices(), lang)) }
    loadVoices().then(load)
    ss.addEventListener?.('voiceschanged', load)
    setChosen(getPrefs()[key] || '')
    return () => { live = false; ss.removeEventListener?.('voiceschanged', load) }
  }, [lang, key])
  if (!canSpeak()) return null
  const start = async (from = 0, o = {}) => {
    const voice = pickVoice(await loadVoices(), lang, o.chosen ?? chosen)
    if (hi && !voice) { setState('novoice'); return }
    setState('playing')
    run.current = speakAll(items, { lang, rate: RATES[o.speed ?? speed] || 1, voice, from, onPart: k => { setPart(k); if (k === null) setState(s => (s === 'playing' ? 'idle' : s)) } })
  }
  const pause = () => { const at = run.current?.at() ?? 0; run.current?.stop(); run.current = { stop() {}, at: () => at }; setState('paused') }
  const stop = () => { run.current?.stop(); run.current = null; setState('idle') }
  const again = o => { if (state === 'playing') { const at = run.current?.at() ?? 0; run.current?.stop(); start(at, o) } }
  const changeSpeed = v => { setSpeed(v); setPrefs({ ...getPrefs(), speechRate: v }); again({ speed: v }) }
  const changeVoice = id => { setChosen(id); setPrefs({ ...getPrefs(), [key]: id }); again({ chosen: id }) }
  const current = pickVoice(voices, lang, chosen)
  return (
    <div className="listen" role="group" aria-label={t('Listen to this summary')}>
      {state === 'playing'
        ? <button type="button" className="btn ghost sm" onClick={pause}><Icon name="pause" size={16} /> {t('Pause')}</button>
        : <button type="button" className="btn ghost sm listen-go" onClick={() => start(state === 'paused' ? run.current?.at() ?? 0 : 0)}>
            <Icon name="sound" size={16} /> {state === 'paused' ? t('Resume') : t('Listen')}</button>}
      {(state === 'playing' || state === 'paused') && <button type="button" className="btn quiet sm" onClick={stop}><Icon name="stop" size={14} /> {t('Stop')}</button>}
      <span className="listen-speed" role="group" aria-label={t('Speed')}>
        {Object.entries(SPEED).map(([k, label]) => (
          <button key={k} type="button" className={speed === k ? 'on' : undefined} aria-pressed={speed === k} onClick={() => changeSpeed(k)}>{t(label)}</button>))}
      </span>
      {voices.length > 1 && <label className="listen-voice"><span className="mute">{t('Voice')}</span>
        <select value={current ? voiceId(current) : ''} onChange={e => changeVoice(e.target.value)}>
          {voices.map(v => <option key={voiceId(v)} value={voiceId(v)}>{voiceLabel(v)}</option>)}
        </select></label>}
      {state === 'novoice' && <p className="mute small listen-note" role="status">{t('This device has no Hindi voice yet. Add one in your phone’s settings (Text-to-speech), or switch the app to English to listen.')}</p>}
    </div>
  )
}

/* Lower-case a label for the middle of a sentence, but keep AC, TV, LED as they are. */
const soft = s => String(s).replace(/\b([A-Z][a-z]+)\b/g, w => w.toLowerCase())

function Story({ mood, title, lines, tone = '', intro = null }) {
  const [part, setPart] = useState(null)            // which line is being read aloud: 0 is the title
  const shown = lines.filter(Boolean)
  return (
    <section className={'story card ' + tone + (part !== null ? ' speaking' : '')} aria-label="Summary" aria-live="polite">
      <Watt mood={mood} size={68} className="story-watt" />
      <div className="story-text">
        <h2 className={part === 0 ? 'reading' : undefined}>{title}</h2>
        {shown.map((l, i) => <p key={i} className={part === i + 1 ? 'reading' : undefined}>{l}</p>)}
        <Listen title={title} lines={shown} intro={intro} part={part} setPart={setPart} />
      </div>
    </section>
  )
}

export function ForecastStory({ r, cmp }) {
  const t = useT(), hi = t.lang === 'hi'
  const [tf, , ready] = useTariff()
  const n = r.days.length
  const peak = r.days.reduce((a, d) => (d.kwh > a.kwh ? d : a), r.days[0])
  const hottest = r.days.reduce((a, d) => ((d.temp_max ?? -99) > (a.temp_max ?? -99) ? d : a), r.days[0])
  const hot = hottest.temp_max != null && hottest.temp_max >= HOT_C
  const cost = ready ? periodBill(r.total_kwh, n, tf).total : null
  const st = r.students && Math.abs(r.students.factor - 1) >= 0.01 ? r.students : null   // students present changed it
  let mood = hot ? 'hot' : 'happy', tone = ''
  let title = hi ? `अगले ${n} दिनों में लगभग ${fmt(r.total_kwh)} यूनिट` : `About ${fmt(r.total_kwh)} units over the next ${n} ${n === 1 ? 'day' : 'days'}`
  if (cmp?.wape_pct != null) {
    const close = cmp.wape_pct <= 15
    mood = close ? 'cheer' : 'sad'; tone = close ? 'good' : 'bad'
    title = hi ? (close ? `बढ़िया! अनुमान औसतन सिर्फ़ ${fmt(cmp.wape_pct, 1)}% अलग रहा` : `अनुमान औसतन ${fmt(cmp.wape_pct, 1)}% अलग रहा`)
      : (close ? `Close! The forecast was off by only ${fmt(cmp.wape_pct, 1)}% on average` : `The forecast was off by ${fmt(cmp.wape_pct, 1)}% on average`)
  }
  const lines = hi ? [
    `यानी रोज़ लगभग ${fmt(r.total_kwh / n)} यूनिट (kWh)। कुल मिलाकर ज़्यादातर ${fmt(r.total_low)} से ${fmt(r.total_high)} के बीच।${cost != null ? ` आपके रेट से लगभग ${rupees(cost)}।` : ''}`,
    `सबसे ज़्यादा खपत ${DAY(peak.date, true)} को होगी, लगभग ${fmt(peak.kwh)} यूनिट।`,
    hot && `गर्म दिन आ रहे हैं: ${DAY(hottest.date, true)} को ${Math.round(hottest.temp_max)} °C तक। पंखे और AC से खपत बढ़ेगी।`,
    st && `इसमें ${st.pct}% छात्रों की मौजूदगी का असर जोड़ा गया है: ${st.ref_pct}% की तुलना में लगभग ${Math.abs(Math.round((st.factor - 1) * 100))}% ${st.factor < 1 ? 'कम' : 'ज़्यादा'}।`,
    r.mode === 'typical' && 'यह आपके जैसी इमारतों की सामान्य खपत है। अगली बार पिछले महीने का बिल डालें, अनुमान लगभग चार गुना सटीक होगा।',
    cost == null && 'रुपये में देखने के लिए नीचे अपना बिजली रेट डालें।',
  ] : [
    `That’s about ${fmt(r.total_kwh / n)} units (kWh) a day, most likely between ${fmt(r.total_low)} and ${fmt(r.total_high)} in total.${cost != null ? ` At your rates, about ${rupees(cost)}.` : ''}`,
    `The busiest day should be ${DAY(peak.date)}, at about ${fmt(peak.kwh)} units.`,
    hot && `Hot days ahead: up to ${Math.round(hottest.temp_max)} °C on ${DAY(hottest.date)}. Fans and air conditioning will push use up.`,
    st && `Adjusted for ${st.pct}% of the usual students: about ${Math.abs(Math.round((st.factor - 1) * 100))}% ${st.factor < 1 ? 'less' : 'more'} than with ${st.ref_pct}% present.`,
    r.mode === 'typical' && 'This is the typical use for buildings like yours. Add last month’s bill next time and the forecast gets about four times closer.',
    cost == null && 'Add your electricity rate below to see this in rupees.',
  ]
  return <Story mood={mood} tone={tone} title={title} lines={lines} intro={cmp?.wape_pct != null ? INTRO.check : INTRO.forecast} />
}

export function PlanStory({ r, area, place }) {
  const t = useT(), hi = t.lang === 'hi'
  const [tf, , ready] = useTariff()
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const cost = ready ? yearBills(r.months.map(m => m.kwh), tf).total : null
  const lines = hi ? [
    `${place ? `${place} में ` : ''}${fmt(area)} m² की ${CAT_HI[r.category] || r.category} इमारत में हर महीने लगभग ${fmt(r.total_kwh / 12)} यूनिट (kWh) लगेंगे।${cost != null ? ` आपके रेट से लगभग ${rupees(cost / 12)} महीना, ${rupees(cost)} साल।` : ''}`,
    `ऐसी ज़्यादातर इमारतें साल में ${fmt(r.total_low)} से ${fmt(r.total_high)} यूनिट खर्च करती हैं। इमारत कैसे चलाई जाती है, यह उसके आकार से ज़्यादा मायने रखता है।`,
    `सबसे ज़्यादा खपत ${MONTH_HI[peak.month - 1]} में होगी${peak.temp_mean != null ? `, जब औसत तापमान ${Math.round(peak.temp_mean)} °C रहता है` : ''}।`,
    cost == null && 'रुपये में देखने के लिए नीचे अपना बिजली रेट डालें।',
  ] : [
    `${/^[aeiou]/i.test(r.category) ? 'An' : 'A'} ${soft(r.category)} building of ${fmt(area)} m²${place ? ` in ${place}` : ''} would use about ${fmt(r.total_kwh / 12)} units (kWh) a month.${cost != null ? ` At your rates that’s about ${rupees(cost / 12)} a month, ${rupees(cost)} a year.` : ''}`,
    `Most buildings like it use between ${fmt(r.total_low)} and ${fmt(r.total_high)} units a year. How it is run matters more than its size.`,
    `The busiest month should be ${MONTH[peak.month - 1]}${peak.temp_mean != null ? `, when it averages ${Math.round(peak.temp_mean)} °C` : ''}.`,
    cost == null && 'Add your electricity rate below to see this in rupees.',
  ]
  return <Story mood="happy" intro={INTRO.plan} title={hi ? `साल में लगभग ${fmt(r.total_kwh)} यूनिट` : `About ${fmt(r.total_kwh)} units a year`} lines={lines} />
}

export function ApplianceStory({ r }) {
  const t = useT(), hi = t.lang === 'hi'
  const [tf, , ready] = useTariff()
  const top = r.breakdown[0]
  const cost = ready ? yearBills(r.months.map(m => m.kwh), tf).total : null
  // the biggest saving from a higher star rating, if any
  const best = r.breakdown.filter(b => b.stars).map(b => {
    const top5 = Object.keys(b.stars.kwh_year).sort().pop()
    return { b, save: b.kwh_year - b.stars.kwh_year[top5], star: top5 }
  }).sort((a, b) => b.save - a.save)[0]
  const lines = hi ? [
    `ये उपकरण साल में लगभग ${fmt(r.total_kwh)} यूनिट (kWh) खर्च करेंगे।${cost != null ? ` आपके रेट से लगभग ${rupees(cost / 12)} महीना।` : ''}`,
    top && `सबसे ज़्यादा बिजली ${top.name} में जाती है: कुल का ${Math.round(top.share * 100)}%।`,
    best && best.save >= 1 && `${best.star} स्टार वाला ${best.b.name} लेने से साल में लगभग ${fmt(best.save)} यूनिट बचेंगे।`,
    cost == null && 'रुपये में देखने के लिए नीचे अपना बिजली रेट डालें।',
  ] : [
    `These appliances would use about ${fmt(r.total_kwh)} units (kWh) a year.${cost != null ? ` At your rates, about ${rupees(cost / 12)} a month.` : ''}`,
    top && `The biggest user is the ${soft(top.name)}: ${Math.round(top.share * 100)}% of the total.`,
    best && best.save >= 1 && `Choosing a ${best.star} star ${soft(best.b.name)} would save about ${fmt(best.save)} units a year.`,
    cost == null && 'Add your electricity rate below to see this in rupees.',
  ]
  return <Story mood={best && best.save > r.total_kwh * 0.05 ? 'think' : 'happy'} intro={INTRO.appliance}
    title={hi ? `महीने में लगभग ${fmt(r.total_kwh / 12)} यूनिट` : `About ${fmt(r.total_kwh / 12)} units a month`} lines={lines} />
}

const VERDICT = {
  low: { mood: 'cheer', tone: 'good', en: 'Your bill is lower than most similar homes', hi: 'आपका बिल ज़्यादातर ऐसे घरों से कम है' },
  normal: { mood: 'happy', tone: 'good', en: 'Your bill looks normal', hi: 'आपका बिल सामान्य है' },
  a_bit_high: { mood: 'think', tone: '', en: 'Your bill is a bit high', hi: 'आपका बिल थोड़ा ज़्यादा है' },
  high: { mood: 'sad', tone: 'bad', en: 'Your bill is high', hi: 'आपका बिल ज़्यादा है' },
}
const HOME_HI = { basic: 'बिना AC और गीज़र वाले घरों', water_heater: 'गीज़र वाले (बिना AC) घरों', ac: 'AC वाले घरों' }
export function BillStory({ r }) {
  const t = useT(), hi = t.lang === 'hi'
  const v = VERDICT[r.verdict]
  const home = r.compared_with.kind === 'home'
  let title = hi ? v.hi : v.en
  if (!home) title = hi ? title.replace('घरों', 'इमारतों') : title.replace('homes', 'buildings')
  const check = !!r.check_units                    // units that can't be right: don't cheer a "low bill"
  if (check) title = hi ? 'कृपया ये यूनिट जाँचें' : 'Please check these units'
  const lines = hi ? [
    `आपने ${r.days} दिनों में ${fmt(r.units)} यूनिट (kWh) खर्च किए: रोज़ लगभग ${fmt(r.per_day, 1)}, यानी महीने में ${fmt(r.per_month)}।`,
    `यह लगभग ${r.position}% ${home ? HOME_HI[r.home_type] : `इसी आकार की ${CAT_HI[r.category] || r.category} इमारतों`} से ज़्यादा है। उनमें से आधे हर महीने ${fmt(r.typical_per_month.p25)} से ${fmt(r.typical_per_month.p75)} यूनिट खर्च करते हैं।`,
    r.rate != null && `आपने प्रति यूनिट लगभग ${rupees(r.rate, 2)} दिए, फ़िक्स्ड चार्ज और टैक्स मिलाकर।`,
    r.plan && (Math.abs(r.plan.gap_pct) <= 15 ? `आपकी उपकरण सूची लगभग पूरे बिल को समझा देती है (${fmt(r.units)} में से ${fmt(r.plan.units)} यूनिट)।`
      : r.plan.gap_pct > 0 ? `आपकी उपकरण सूची ${fmt(r.units)} में से सिर्फ़ ${fmt(r.plan.units)} यूनिट समझाती है। नीचे संभावित कारण देखें।`
        : `आपकी उपकरण सूची बिल से ज़्यादा (${fmt(r.plan.units)} यूनिट) मानती है।`),
  ] : [
    `You used ${fmt(r.units)} units (kWh) in ${r.days} days: about ${fmt(r.per_day, 1)} a day, or ${fmt(r.per_month)} a month.`,
    `That’s more than about ${r.position}% of ${home ? soft(r.compared_with.label) : `${soft(r.category)} buildings of this size`}. Half of them use between ${fmt(r.typical_per_month.p25)} and ${fmt(r.typical_per_month.p75)} units a month.`,
    r.rate != null && `You paid about ${rupees(r.rate, 2)} per unit, including fixed charges and taxes.`,
    r.plan && (Math.abs(r.plan.gap_pct) <= 15 ? `Your appliance list explains almost all of it (${fmt(r.plan.units)} of ${fmt(r.units)} units).`
      : r.plan.gap_pct > 0 ? `Your appliance list explains only ${fmt(r.plan.units)} of ${fmt(r.units)} units. See the likely reasons below.`
        : `Your appliance list expects more (${fmt(r.plan.units)} units) than the bill shows.`),
  ]
  return <Story mood={check ? 'think' : v.mood} tone={check ? '' : v.tone} title={title} lines={lines} intro={INTRO.bill} />
}
