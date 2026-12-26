import React, { useEffect, useRef, useState } from 'react'
import { fmt } from '../api.js'
import { dayNum } from '../billread.js'
import { useT } from '../i18n.js'
import { Icon } from './ui.jsx'
import { unitsWarning } from '../sanity.js'

/*
 "Read it from a photo or PDF": the person picks a picture or PDF of their bill, the browser reads
 it (see reader/readfile.js), and we show what we found next to a small copy of the picture.
 Nothing is filled in until they press "Use these", and the fields stay editable afterwards.
 The file never leaves the device.

 Props: onUse({ units, start, end, amount }); oldest/latest limit the bill period the form
 accepts (ISO dates); amount=false hides the amount (the forecast form doesn't need it).
*/
const dname = (iso, hi) => new Date(iso + 'T00:00:00').toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const STAGE = {
  opening: 'Opening the file…',
  loading: 'Getting the reader ready…',
  reading: 'Reading the bill…',
  hindi: 'Reading the Hindi labels too…',
}
const FAIL = {
  big: 'That file is too big. Use a photo or PDF under 25 MB.',
  type: 'Choose a photo (JPG or PNG) or a PDF of the bill.',
  picture: 'This picture could not be opened here. Take a screenshot of it, or save it as a JPG, and try again.',
  pdf: 'This PDF could not be opened. Try a photo or a screenshot of the bill instead.',
  other: 'Something went wrong while reading. Try again, or type the numbers in.',
}

/* Under the bill fields: "1 unit in a month can't be right" (never blocks, just asks to check). */
const WARN = {
  homeLow: 'That’s only {x} units a day. Even a fridge alone uses about 1 a day. Check the units and the dates.',
  homeHigh: 'That’s about {x} units a day, a lot for one home. Check the units and the dates.',
  building: 'That’s about {e} kWh per m² a year, unusual for a building (most use 10 to 2,000). Check the units, the dates and the floor area.',
}
export function UnitsWarning({ units, days, home, area }) {
  const t = useT()
  const w = unitsWarning({ units, days, home, area })
  if (!w) return null
  const text = t(home ? (w.kind === 'low' ? WARN.homeLow : WARN.homeHigh) : WARN.building)
    .replace('{x}', fmt(w.perDay, w.perDay < 10 ? 2 : 0)).replace('{e}', fmt(w.eui ?? 0))
  return <p className="field-warn" role="status"><Icon name="alert" size={16} /> {text}</p>
}

function Row({ label, value, sure, note }) {
  const t = useT()
  return (
    <div className="rf-row">
      <dt>{t(label)}</dt>
      <dd>{value != null ? <><b>{value}</b> <span className={'rf-tag ' + (sure ? 'ok' : 'check')}>{sure ? t('Looks right') : t('Please check')}</span></>
        : <span className="mute">{t('Not found')}</span>}
        {note && <small className="mute">{note}</small>}</dd>
    </div>
  )
}

export default function BillReader({ onUse, oldest = null, latest = null, amount = true }) {
  const t = useT(), hi = t.lang === 'hi'
  const [st, setSt] = useState({ step: 'idle' })
  const [pw, setPw] = useState('')
  const [drag, setDrag] = useState(false)
  const job = useRef(null)
  const input = useRef(null)
  useEffect(() => () => job.current?.abort(), [])

  async function read(file, password) {
    if (!file) return
    if (file.size > 25e6) return setSt({ step: 'idle', fail: 'big' })
    if (!/^image\//.test(file.type) && !/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name || '')) return setSt({ step: 'idle', fail: 'type' })
    job.current?.abort()
    const ac = new AbortController()
    job.current = ac
    setSt({ step: 'working', stage: 'opening', pct: 0 })
    try {
      const { readBillFile } = await import('../reader/readfile.js')
      const r = await readBillFile(file, {
        signal: ac.signal, password,
        onStage: (stage, pct) => { if (!ac.signal.aborted) setSt(s => (s.step === 'working' ? { ...s, stage, pct } : s)) },
      })
      if (!ac.signal.aborted) { setSt({ step: 'done', ...r }); setPw('') }
    } catch (e) {
      if (ac.signal.aborted || e?.message === 'cancelled') return
      if (e?.message === 'locked' || e?.message === 'wrong password') setSt({ step: 'locked', file, wrong: e.message === 'wrong password' })
      else setSt({ step: 'idle', fail: FAIL[e?.message] ? e.message : 'other' })
    }
  }
  const stop = () => { job.current?.abort(); setSt({ step: 'idle' }) }
  const pick = () => input.current?.click()
  const fileInput = <input ref={input} type="file" accept="image/*,application/pdf,.pdf" hidden data-testid="bill-file"
    onChange={e => { read(e.target.files?.[0]); e.target.value = '' }} />

  if (st.step === 'working') {
    const pct = st.stage === 'reading' || st.stage === 'hindi' ? Math.round(st.pct * 100) : null
    return (
      <div className="reader working" role="status" aria-live="polite">
        <span className="reader-doc" aria-hidden="true"><Icon name="file" size={30} /><i /></span>
        <div className="reader-msg">
          <b>{t(STAGE[st.stage] || STAGE.reading)}{pct != null ? ` ${pct}%` : ''}</b>
          <span className="reader-bar" aria-hidden="true"><i className={pct == null ? 'busy' : ''} style={pct == null ? null : { width: `${pct}%` }} /></span>
          <small className="mute">{t('The first time takes longer: the reader (about 7 MB) downloads once, then works offline from the cache.')}</small>
        </div>
        <button type="button" className="btn ghost sm" onClick={stop}>{t('Cancel')}</button>
      </div>
    )
  }

  if (st.step === 'locked') {
    const open = () => read(st.file, pw)
    return (
      <div className="reader locked">
        <span className="reader-ic" aria-hidden="true"><Icon name="lock" size={22} /></span>
        <div className="reader-msg">
          <b>{st.wrong ? t('That password didn’t open it. Try again.') : t('This PDF is locked with a password.')}</b>
          <small className="mute">{t('Electricity companies often use your account number or date of birth. The email or SMS with the bill usually says which. The password stays on this device.')}</small>
          <div className="reader-pw">
            <label className="sr-only" htmlFor="bill-pw">{t('PDF password')}</label>
            <input id="bill-pw" type="password" autoComplete="off" value={pw} onChange={e => setPw(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); open() } }} />
            <button type="button" className="btn primary sm" onClick={open} disabled={!pw}>{t('Open')}</button>
            <button type="button" className="btn quiet sm" onClick={stop}>{t('Cancel')}</button>
          </div>
        </div>
      </div>
    )
  }

  if (st.step === 'done') {
    const b = st.bill
    if (b.isBill === false) {                     // class notes, a receipt…: say so, offer nothing to fill in
      return (
        <div className="reader done notbill">
          <div className="reader-found">
            <h3>{t('This doesn’t look like an electricity bill')}</h3>
            <p className="mute small">{t('We couldn’t find what every bill has, such as the account number, units, meter readings or amount due. Choose a photo or PDF of the bill, or type the numbers in.')}</p>
            <div className="reader-actions">
              <button type="button" className="btn primary" onClick={pick}>{t('Try another photo or PDF')}</button>
              <button type="button" className="btn quiet" onClick={stop}>{t('I’ll type them')}</button>
            </div>
            {st.text?.trim() && <details className="reader-text"><summary>{t('Show the text we read')}</summary><pre>{st.text.trim()}</pre></details>}
          </div>
          {fileInput}
        </div>
      )
    }
    const days = b.start && b.end ? dayNum(b.end) - dayNum(b.start) + 1 : null
    const inRange = b.start && (!oldest || b.end >= oldest) && (!latest || b.end <= latest)
    const any = b.units || b.start || (amount && b.amount)
    // A PDF's text is exact. A photo is read by OCR, which can misread a digit, so there only
    // units that match the meter readings count as "looks right"; everything else asks for a check.
    const exact = st.source === 'pdf'
    const use = () => {
      onUse({ units: b.units?.value ?? null, start: inRange ? b.start : null, end: inRange ? b.end : null, amount: amount ? b.amount?.value ?? null : null })
      setSt({ step: 'used' })
    }
    const unitNote = b.units?.how === 'both' ? t('Matches the meter readings on the bill.') : b.units?.how === 'readings' ? t('Worked out from the two meter readings.') : null
    const dateNote = !b.start ? null : b.start && !inRange ? (oldest && b.end < oldest ? t('This bill is too old for a forecast: it needs one that ended in the last 3 months. You can still use its units with newer dates.') : null)
      : b.period?.how === 'bill date' ? t('Guessed from the bill date. Please check the dates on the bill.') : b.period?.how === 'guess' ? t('Guessed from the dates on the bill. Please check them.') : null
    return (
      <div className="reader done">
        {st.preview && <img className="reader-thumb" src={st.preview} alt={t('The bill you chose')} />}
        <div className="reader-found">
          <h3>{any ? t('Found on your bill') : t('We couldn’t find the numbers on this one')}</h3>
          <dl>
            <Row label="Units used (kWh)" value={b.units ? fmt(b.units.value, b.units.value % 1 ? 1 : 0) : null} sure={b.units?.sure && (exact || b.units.how === 'both')} note={unitNote} />
            <Row label="Bill period" value={b.start ? `${dname(b.start, hi)} – ${dname(b.end, hi)} (${days} ${t('days')})` : null} sure={exact && b.period?.sure && inRange} note={dateNote} />
            {amount && <Row label="Amount to pay" value={b.amount ? `₹${fmt(b.amount.value, b.amount.value % 1 ? 2 : 0)}` : null} sure={exact} />}
          </dl>
          {any && !exact && <p className="mute small">{t('Read from a picture: compare each number with your bill.')}</p>}
          {!any && <p className="mute small">{t('Tips: take the photo straight on, in good light, with the whole bill in the frame. A PDF from your electricity company’s app or email works best.')}</p>}
          <div className="reader-actions">
            {any && <button type="button" className="btn primary" onClick={use}><Icon name="check" size={18} /> {t('Use these')}</button>}
            <button type="button" className="btn ghost" onClick={pick}>{t('Try another photo or PDF')}</button>
            <button type="button" className="btn quiet" onClick={stop}>{t('I’ll type them')}</button>
          </div>
          {st.text?.trim() && <details className="reader-text"><summary>{t('Show the text we read')}</summary><pre>{st.text.trim()}</pre></details>}
        </div>
        {fileInput}
      </div>
    )
  }

  if (st.step === 'used') {
    return (
      <div className="reader used" role="status">
        <Icon name="check" size={18} />
        <span>{t('Filled in from your bill. Check each number against the bill before you go on.')}</span>
        <button type="button" className="btn quiet sm" onClick={pick}>{t('Read another bill')}</button>
        {fileInput}
      </div>
    )
  }

  return (
    <div className={'reader idle' + (drag ? ' drag' : '')}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); read(e.dataTransfer.files?.[0]) }}>
      <button type="button" className="reader-btn" onClick={pick}>
        <span className="reader-ic" aria-hidden="true"><Icon name="scan" size={22} /></span>
        <span className="reader-msg"><b>{t('Read it from a photo or PDF of the bill')}</b>
          <small className="mute">{t('Read here, on this device. Your bill is never uploaded or saved.')}</small></span>
      </button>
      {st.fail && <p className="err" role="alert">{t(FAIL[st.fail])}</p>}
      {fileInput}
    </div>
  )
}
