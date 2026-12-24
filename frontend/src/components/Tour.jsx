import { createPortal } from 'react-dom'
import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './ui.jsx'
import Watt from './Watt.jsx'
import { useT } from '../i18n.js'
import { BRAND } from '../brand.js'

/*
 A one-minute guide for first-time visitors, before they sign up or start the demo.
 An accessible dialog: Esc or "Skip" closes it, Tab stays inside, focus returns afterwards.
*/
const KEY = 'ef-tour-seen'
export const tourSeen = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
const markSeen = () => { try { localStorage.setItem(KEY, '1') } catch { /* storage may be blocked */ } }

const SLIDES_EN = [
  { mood: 'happy', title: 'Hi, I’m Watt', body: <>
    <p>{BRAND} tells you <b>how much electricity a building will use</b>, and what it will cost.</p>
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

const SLIDES_HI = [
  { mood: 'happy', title: 'नमस्ते, मैं वॉट हूँ', body: <>
    <p>एनर्जी फ़ोरकास्टर बताता है कि <b>किसी इमारत में कितनी बिजली लगेगी</b>, और उसका खर्च कितना होगा।</p>
    <p>यह घर, दुकान, स्कूल, हॉस्टल और दफ़्तर, सबके लिए काम करता है। कुछ तकनीकी जानने की ज़रूरत नहीं: हम आसान सवाल पूछते हैं।</p></> },
  { mood: 'look', title: 'आप ये चार काम कर सकते हैं', body: <ul className="tour-list">
    <li><Icon name="bolt" /><span><b>आने वाले दिनों का अनुमान</b>, चालू इमारत के लिए</span></li>
    <li><Icon name="bill" /><span><b>बिल सामान्य है या नहीं</b>, असली घरों से तुलना करके</span></li>
    <li><Icon name="plan" /><span><b>नई इमारत का सालाना अनुमान</b>, बनने से पहले</span></li>
    <li><Icon name="plug" /><span><b>उपकरणों से हिसाब</b>, और कौन-सी स्टार रेटिंग ज़्यादा बचाती है</span></li></ul> },
  { mood: 'think', title: 'एक चीज़ बहुत मदद करती है', body: <>
    <div className="tour-bill" aria-hidden="true">
      <span>बिलिंग अवधि</span><b>01 नवंबर से 30 नवंबर</b>
      <span>यूनिट खपत</span><b className="hl">214</b>
      <span>देय राशि</span><b>₹1,520</b>
    </div>
    <p>आपका बिजली बिल। उस पर लिखे <b>यूनिट</b> (1 यूनिट = 1 kWh) बताते हैं कि आपकी इमारत असल में कैसे चलती है, जिससे हर जवाब ज़्यादा सटीक होता है।</p>
    <p className="mute">बिल नहीं है? कोई बात नहीं। आपको अपने जैसी इमारतों की सामान्य खपत मिलेगी।</p></> },
  { mood: 'cheer', title: 'मुफ़्त, और आपका डेटा सिर्फ़ आपका', body: <>
    <p>आपके नतीजे सिर्फ़ आप देख सकते हैं। न कोई विज्ञापन, न कोई शुल्क: यह एक मुफ़्त छात्र प्रोजेक्ट है।</p>
    <p>डेमो के लिए न ईमेल चाहिए, न पासवर्ड। डेमो छोड़ने पर या 24 घंटे बाद वह मिट जाता है।</p></> },
]

export default function Tour({ open, onClose, finish }) {
  const t = useT()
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
  const SLIDES = t.lang === 'hi' ? SLIDES_HI : SLIDES_EN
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
  // rendered at the end of <body>, so no section's stacking (the landing's layers) can sit on top of it
  return createPortal(
    <div className="tour-bg" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" ref={box} onKeyDown={onKey}>
        <button type="button" className="tour-skip" onClick={close} data-first>{t.lang === 'hi' ? 'छोड़ें' : 'Skip'}</button>
        <div className="tour-slide" key={i}>
          <Watt mood={s.mood} size={86} />
          <div>
            <p className="tour-step mute small">{t.lang === 'hi' ? `${SLIDES.length} में से ${i + 1}` : `${i + 1} of ${SLIDES.length}`}</p>
            <h2 id="tour-title">{s.title}</h2>
            <div className="tour-body">{s.body}</div>
          </div>
        </div>
        <div className="tour-foot">
          <div className="tour-dots" aria-hidden="true">{SLIDES.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}</div>
          {i > 0 && <button type="button" className="btn ghost" onClick={() => setI(i - 1)}><Icon name="back" /> {t('Back')}</button>}
          {!last ? <button type="button" className="btn primary" onClick={() => setI(i + 1)}>{t.lang === 'hi' ? 'आगे' : 'Next'} <Icon name="next" /></button>
            : finish ? <button type="button" className="btn primary" onClick={() => { markSeen(); finish.run() }}>{t(finish.label)}</button>
              : <button type="button" className="btn primary" onClick={close}>{t.lang === 'hi' ? 'ठीक है' : 'Got it'}</button>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
