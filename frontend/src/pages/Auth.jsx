import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import WireCity from '../components/WireCity.jsx'
import Watt from '../components/Watt.jsx'
import { motionOK } from '../prefs.js'
import { Icon, LangButton, Logo, ThemeButton } from '../components/ui.jsx'
import { useT } from '../i18n.js'
import { DemoButton, TourButton } from './Landing.jsx'
import { BRAND } from '../brand.js'

const safeNext = n => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/app')

function strength(pw) {
  if (!pw) return null
  let s = 0
  if (pw.length >= 10) s++
  if (pw.length >= 14) s++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) s++
  return [{ t: 'Too short', c: 'var(--danger)' }, { t: 'Weak', c: 'var(--ember)' }, { t: 'Fair', c: 'var(--amber)' }, { t: 'Good', c: 'var(--cyan)' }, { t: 'Strong', c: 'var(--cyan)' }][pw.length < 10 ? 0 : s]
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export default function Auth({ mode }) {
  const t = useT()
  const { user, meta, login, register } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const next = safeNext(params.get('next'))
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [name, setName] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(params.get('error') === 'google' ? 'Google sign-in did not complete. Please try again.' : '')
  const isReg = mode === 'register'
  const st = isReg ? strength(pw) : null
  const [focus, setFocus] = useState(null)
  const [sadTick, setSadTick] = useState(0)          // bumps on each error, to replay the shake
  const [sad, setSad] = useState(false)
  const [cheer, setCheer] = useState(false)
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
  const mood = cheer ? 'cheer' : sad ? 'sad' : focus === 'password' ? (show ? 'peek' : 'cover')
    : focus === 'email' ? (emailOk ? 'happy' : 'look') : 'idle'
  const say = {
    idle: isReg ? 'Hi, I’m Watt. Let’s set up your account.' : 'Hi, I’m Watt. Sign in and I’ll light the way.',
    look: 'Typing your email…', happy: 'That email looks right.',
    cover: 'I’m not looking.', peek: 'Just a quick peek.',
    sad: isReg ? 'Hmm, that didn’t work. Read the message below.' : 'Hmm, that didn’t work. Check your email and password.',
    cheer: isReg ? 'Welcome aboard!' : 'You’re in!',
  }[mood]

  useEffect(() => { if (user && !cheer) nav(next, { replace: true }) }, [user, cheer, next, nav])
  useEffect(() => { if (!sad) return; const t = setTimeout(() => setSad(false), 2600); return () => clearTimeout(t) }, [sad, sadTick])
  useEffect(() => { setErr(e => (params.get('error') === 'google' ? e : '')) }, [mode, params])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const fail = m => { setErr(m); setSad(true); setSadTick(t => t + 1) }
    if (!emailOk) { fail('Enter a valid email address.'); return }
    if (isReg && pw.length < 10) { fail('Use at least 10 characters for your password.'); return }
    setBusy(true)
    setCheer(true)                                   // hold the redirect for a moment so Watt can celebrate
    try {
      isReg ? await register(email, pw, name) : await login(email, pw)
      setFocus(null)
      setTimeout(() => setCheer(false), motionOK() ? 1100 : 0)
    } catch (ex) { setCheer(false); fail(ex.message) }
    finally { setBusy(false) }
  }

  return (
    <div className="auth">
      <section className="auth-art">
        <WireCity className="auth-canvas" />
        <Link to="/" className="side-logo auth-logo"><Logo /><span>{BRAND}</span></Link>
        <div className="auth-caption">
          <h2>{isReg ? 'Every building has its own rhythm' : 'Welcome back'}</h2>
          <p className="mute">{isReg ? 'Create a free account to forecast your building, plan new ones and keep your history in one place.' : 'Sign in to see your forecasts, plans and history.'}</p>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-theme"><LangButton className="langbtn" /><ThemeButton /></div>
        <div className="auth-card rise">
          <div className="tabs" role="tablist">
            <Link role="tab" aria-selected={!isReg} to={`/login${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`}>Sign in</Link>
            <Link role="tab" aria-selected={isReg} to={`/register${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`}>Create account</Link>
          </div>
          <div className="watt-wrap">
            <Watt mood={mood} lookX={focus === 'email' ? Math.min(email.length / 28, 1) * 2 - 1 : 0} size={84} />
            <p className={'watt-say' + (mood === 'sad' ? ' bad' : mood === 'happy' || mood === 'cheer' ? ' good' : '')} aria-hidden="true">{say}</p>
          </div>
          <h1 className="auth-title">{isReg ? t('Create your free account') : `${t('Sign in to')} ${BRAND}`}</h1>

          {meta?.google_sign_in !== false && (
            <>
              <a className="btn google block big" href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}><GoogleMark /> {t('Continue with Google')}</a>
              <div className="or"><span>or use your email</span></div>
            </>
          )}

          <form onSubmit={submit} noValidate className="auth-form">
            {isReg && <label className="field"><span>Your name <span className="mute">(optional)</span></span>
              <input id="name" value={name} onChange={e => setName(e.target.value)} maxLength={80} autoComplete="name" /></label>}
            <label className="field"><span>{t('Email')}</span>
              <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" inputMode="email"
                onFocus={() => setFocus('email')} onBlur={() => setFocus(null)} key={'e' + sadTick} className={sad ? 'shake' : emailOk ? 'ok' : ''} aria-invalid={sad || undefined} /></label>
            <label className="field"><span>{t('Password')}</span>
              <div className="pw">
                <input id="password" type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} required minLength={isReg ? 10 : 1} maxLength={128}
                  autoComplete={isReg ? 'new-password' : 'current-password'}
                  onFocus={() => setFocus('password')} onBlur={() => setFocus(null)} key={'p' + sadTick} className={sad ? 'shake' : ''} aria-invalid={sad || undefined} />
                <button type="button" className="pw-toggle" onMouseDown={e => e.preventDefault()} onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}><Icon name="eye" /></button>
              </div>
              {!isReg && <details className="forgot small">
                <summary>Forgot password?</summary>
                <p>{meta?.google_sign_in !== false && <>If this email is a Google account, use <b>Continue with Google</b> above. It signs you in without the password. </>}Otherwise, ask the site admin to reset it for you.</p>
              </details>}
              {isReg && <small>{st ? <span style={{ color: st.c }}>{st.t}</span> : 'At least 10 characters.'} A short sentence is easy to remember and hard to guess.</small>}
            </label>
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn primary block big" disabled={busy}>{busy ? t(isReg ? 'Creating account…' : 'Signing in…') : t(isReg ? 'Create account' : 'Sign in')}</button>
          </form>
          <div className="auth-demo"><span className="mute small">{t('Just looking?')}</span><DemoButton className="btn quiet" /><TourButton className="btn quiet">New here? 1-minute tour</TourButton></div>
          <p className="mute small auth-note">Free and non-commercial. We store only what the app needs. <Link to="/privacy">Privacy</Link></p>
        </div>
      </section>
    </div>
  )
}
