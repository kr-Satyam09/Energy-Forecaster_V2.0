import React, { useState } from 'react'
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
  const { setUser, logout } = useAuth()
  const nav = useNavigate()
  const [p, setP] = useState(getPrefs())
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [toast, show] = useToast()
  const update = (k, v) => { const n = { ...p, [k]: v }; setP(n); setPrefs(n) }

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
      <div className="page-head"><h1 className="page-title">Settings</h1></div>
      <div className="card set-group">
        <h3>Display</h3>
        <div className="toggle" role="group" aria-labelledby="theme-l">
          <span><b id="theme-l">Theme</b><small className="mute">Light, dark, or follow your device.</small></span>
          <div className="switch">{[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) =>
            <button key={k} type="button" aria-pressed={p.theme === k} onClick={() => update('theme', k)}>{l}</button>)}</div>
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
        <h3>Sign out</h3>
        <div><button className="btn ghost" onClick={async () => { await logout(); nav('/') }}><Icon name="out" /> Sign out</button></div>
      </div>
      <form className="card set-group danger-zone" onSubmit={del}>
        <h3>Delete account</h3>
        <p className="mute">This permanently deletes your account, forecasts, plans and feedback. It cannot be undone.</p>
        <label className="field"><span>Type DELETE to confirm</span><input id="confirm" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="off" /></label>
        <div><button className="btn danger" disabled={confirm !== 'DELETE'}>Delete my account</button></div>
      </form>
      {err && <p className="err">{err}</p>}
      {toast}
    </div>
  )
}
