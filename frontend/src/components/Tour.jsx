import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './ui.jsx'
import Watt from './Watt.jsx'

/*
 A one-minute guide for first-time visitors, before they sign up or start the demo.
 An accessible dialog: Esc or "Skip" closes it, Tab stays inside, focus returns afterwards.
*/
const KEY = 'ef-tour-seen'
export const tourSeen = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
const markSeen = () => { try { localStorage.setItem(KEY, '1') } catch { /* storage may be blocked */ } }

const SLIDES = [
  { mood: 'happy', title: 'Hi, I’m Watt', body: <>
    <p>Energy Forecaster tells you <b>how much electricity a building will use</b>, and what it will cost.</p>
    <p>It works for homes, shops, schools, hostels and offices. You don’t need to know anything technical: we ask simple questions in plain words.</p></> },
  { mood: 'look', title: 'Four things you can do', body: <ul className="tour-list">
    <li><Icon name="bolt" /><span><b>Forecast the next days</b> for a building in use</span></li>
    <li><Icon name="bill" /><span><b>Check if your bill is normal</b> against real homes</span></li>
    <li><Icon name="plan" /><span><b>Estimate a new building’s year</b> before it’s built</span></li>
    <li><Icon name="plug" /><span><b>Work it out from appliances</b>, and see which star rating saves more</span></li></ul> },
  { mood: 'think', title: 'One thing that helps a lot', body: <>
    <div className="tour-bill" aria-hidden="true">
      <span>Billing period</span><b>01 Nov to 30 Nov</b>
      <span>Units consumed</span><b className="hl">214</b>
      <span>Amount payable</span><b>₹1,520</b>
    </div>
    <p>Your electricity bill. The <b>units</b> on it (1 unit = 1 kWh) tell us how your building is really run, so every answer gets much closer.</p>
    <p className="mute">No bill? That’s fine. You’ll get the typical use for buildings like yours.</p></> },
  { mood: 'cheer', title: 'Free, and your data stays yours', body: <>
    <p>Only you can see your results. There are no ads and no charges: this is a free student project.</p>
    <p>The demo needs no email or password, and it’s deleted when you leave or after 24 hours.</p></> },
]

export default function Tour({ open, onClose, finish }) {
  const [i, setI] = useState(0)
  const box = useRef(null)
  const back = useRef(null)
  useEffect(() => {
    if (!open) return
    setI(0)
    back.current = document.activeElement
    const t = setTimeout(() => box.current?.querySelector('[data-first]')?.focus(), 30)
    return () => { clearTimeout(t); back.current?.focus?.() }
  }, [open])
  if (!open) return null
  const close = () => { markSeen(); onClose() }
  const s = SLIDES[i], last = i === SLIDES.length - 1
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); close() }
    if (e.key === 'ArrowRight' && !last) setI(i + 1)
    if (e.key === 'ArrowLeft' && i > 0) setI(i - 1)
    if (e.key === 'Tab') {                               // keep focus inside the dialog
      const f = [...box.current.querySelectorAll('button')].filter(b => !b.disabled)
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus() }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus() }
    }
  }
  return (
    <div className="tour-bg" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" ref={box} onKeyDown={onKey}>
        <button type="button" className="tour-skip" onClick={close} data-first>Skip</button>
        <div className="tour-slide" key={i}>
          <Watt mood={s.mood} size={86} />
          <div>
            <p className="tour-step mute small">{i + 1} of {SLIDES.length}</p>
            <h2 id="tour-title">{s.title}</h2>
            <div className="tour-body">{s.body}</div>
          </div>
        </div>
        <div className="tour-foot">
          <div className="tour-dots" aria-hidden="true">{SLIDES.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}</div>
          {i > 0 && <button type="button" className="btn ghost" onClick={() => setI(i - 1)}><Icon name="back" /> Back</button>}
          {!last ? <button type="button" className="btn primary" onClick={() => setI(i + 1)}>Next <Icon name="next" /></button>
            : finish ? <button type="button" className="btn primary" onClick={() => { markSeen(); finish.run() }}>{finish.label}</button>
              : <button type="button" className="btn primary" onClick={close}>Got it</button>}
        </div>
      </div>
    </div>
  )
}
