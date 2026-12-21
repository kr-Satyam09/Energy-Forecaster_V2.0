import { getLang, setLang, useT } from '../i18n.js'
import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { getPrefs, setPrefs } from '../prefs.js'
import { Icon, useToast } from '../components/ui.jsx'

function Toggle({ id, checked, onChange, title, desc }) {
  return (
    <label className="toggle" htmlFor={id}>
      <span><b>{title}</b><small className="mute">{desc}</small></span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  )
}

export default function Settings() {
  const t = useT()
  const [lang, setL] = useState(getLang)
  const { user, setUser, logout } = useAuth()
  const [sessions, setSessions] = useState(null)
  const [cur, setCur] = useState(''), [npw, setNpw] = useState('')
  const [pwErr, setPwErr] = useState(''), [pwBusy, setPwBusy] = useState(false)
  const [sureAll, setSureAll] = useState(false)
  useEffect(() => { api('/api/auth/sessions').then(d => setSessions(d.active)).catch(() => {}) }, [])
  const nav = useNavigate()
  const [p, setP] = useState(getPrefs())
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [toast, show] = useToast()
  const update = (k, v) => { const n = { ...getPrefs(), [k]: v }; setP(n); setPrefs(n) }   // fresh copy: keeps the language and unit

  async function download() {
    try {
      const data = await api('/api/account/export')
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: 'energy-forecaster-my-data.json' })
      a.click(); URL.revokeObjectURL(url); show('Your data was downloaded')
    } catch (e) { setErr(e.message) }
  }
  async function del(e) {
    e.preventDefault(); setErr('')
    try { await api('/api/account', { method: 'DELETE', body: { confirm } }); setUser(null); nav('/', { replace: true }) }
    catch (ex) { setErr(ex.message) }
  }
  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">{t('Settings')}</h1></div>
      <div className="set-cols">
      <div className="card set-group">
        <h3>Display</h3>
        <div className="toggle" role="group" aria-labelledby="theme-l">
          <span><b id="theme-l">Theme</b><small className="mute">Light, dark, or follow your device.</small></span>
          <div className="switch">{[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) =>
            <button key={k} type="button" aria-pressed={p.theme === k} onClick={() => update('theme', k)}>{l}</button>)}</div>
        </div>
        <div className="toggle" role="group" aria-labelledby="lang-l">
          <span><b id="lang-l">Language / भाषा</b><small className="mute">Menus, questions and summaries in Hindi. Numbers and technical words stay the same.</small></span>
          <div className="switch">{[['en', 'English'], ['hi', 'हिंदी']].map(([k, l]) =>
            <button key={k} type="button" lang={k} aria-pressed={lang === k} onClick={() => { setLang(k); setL(k) }}>{l}</button>)}</div>
        </div>
        <Toggle id="large" checked={p.large} onChange={v => update('large', v)} title="Larger text" desc="Makes all text and buttons bigger." />
        <Toggle id="calm" checked={p.calm} onChange={v => update('calm', v)} title="Calm mode" desc="Turns off moving backgrounds and animations." />
      </div>
      <div className="card set-group">
        <h3>Your data</h3>
        <p className="mute">Download everything we store about you, as a file.</p>
        <div><button className="btn quiet" onClick={download}>Download my data</button></div>
        <p className="mute small"><Link to="/privacy">How we use your data</Link></p>
      </div>
      <div className="card set-group">
        <h3>Password and sign-in</h3>
        {user.is_demo ? <p className="mute">The demo has no password. Create a free account to keep your forecasts and sign in from any device.</p> : user.has_password ? (
          <form className="pw-form" onSubmit={async e => {
            e.preventDefault(); setPwErr('')
            if (npw.length < 10) { setPwErr('Use at least 10 characters for the new password.'); return }
            setPwBusy(true)
            try { await api('/api/auth/password/change', { method: 'POST', body: { current_password: cur, new_password: npw } }); setCur(''); setNpw(''); setSessions(1); show('Password changed. Other devices were signed out.') }
            catch (ex) { setPwErr(ex.message) } finally { setPwBusy(false) }
          }}>
            <div className="row2">
              <label className="field"><span>Current password</span><input id="cur" type="password" value={cur} onChange={e => setCur(e.target.value)} autoComplete="current-password" /></label>
              <label className="field"><span>New password</span><input id="npw" type="password" value={npw} onChange={e => setNpw(e.target.value)} autoComplete="new-password" /><small>At least 10 characters.</small></label>
            </div>
            {pwErr && <p className="err" role="alert">{pwErr}</p>}
            <div><button className="btn quiet" disabled={pwBusy || !cur || !npw}>{pwBusy ? 'Saving…' : 'Change password'}</button></div>
          </form>
        ) : <p className="mute">You sign in with Google, so there is no password to change here. Google keeps your sign-in secure.</p>}
        <div className="toggle">
          <span><b>{sessions == null ? 'Your devices' : `Signed in on ${sessions} ${sessions === 1 ? 'device' : 'devices'}`}</b><small className="mute">Lost a phone or used a shared computer? Sign out everywhere at once.</small></span>
          {!sureAll ? <button type="button" className="btn ghost" onClick={() => setSureAll(true)}>Sign out of all devices</button>
            : <span className="cta"><button type="button" className="btn danger" onClick={async () => { await api('/api/auth/sessions/revoke-all', { method: 'POST' }); setUser(null); nav('/login', { replace: true }) }}>Yes, sign out everywhere</button>
              <button type="button" className="btn ghost" onClick={() => setSureAll(false)}>Cancel</button></span>}
        </div>
      </div>
      <div className="card set-group">
        <h3>Sign out</h3>
        <div><button className="btn ghost" onClick={logout}><Icon name="out" /> Sign out</button></div>
      </div>
      <form className="card set-group danger-zone" onSubmit={del}>
        <h3>Delete account</h3>
        <p className="mute">This permanently deletes your account, forecasts, plans and feedback. It cannot be undone.</p>
        <label className="field"><span>Type DELETE to confirm</span><input id="confirm" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="off" /></label>
        <div><button className="btn danger" disabled={confirm !== 'DELETE'}>Delete my account</button></div>
      </form>
      </div>
      {err && <p className="err">{err}</p>}
      {toast}
    </div>
  )
}
