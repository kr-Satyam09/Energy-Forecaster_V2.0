import React, { useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Avatar, GeneratedAvatar, Icon, Sparkle, useTilt, useToast } from '../components/ui.jsx'

export default function Profile() {
  const { user, setUser } = useAuth()
  const [name, setName] = useState(user.display_name || '')
  const [source, setSource] = useState(user.avatar.source)
  const [seed, setSeed] = useState(user.avatar.seed)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, show] = useToast()
  const [saved, setSaved] = useState(0)
  const tilt = useTilt(14)
  const preview = { ...user, display_name: name, avatar: { ...user.avatar, source, seed, url: source === 'google' ? (user.avatar.url || null) : null } }
  const googleUrlKnown = user.avatar.google_available

  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try { setUser(await api('/api/account/profile', { method: 'PATCH', body: { display_name: name, avatar_source: source, avatar_seed: seed } })); show('Profile saved'); setSaved(n => n + 1) }
    catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }
  return (
    <form className="page rise" onSubmit={save}>
      <div className="page-head"><h1 className="page-title">Profile</h1></div>
      <div className="profile-grid">
      <div className="card profile-top">
        <span className="avatar-hero" ref={tilt}><span className="avatar-ring" aria-hidden="true" /><Avatar user={preview} size={96} />{saved > 0 && <span key={saved} className="spark-anchor center"><Sparkle /></span>}</span>
        <div><h2>{name || user.email.split('@')[0]}</h2><p className="mute">{user.is_demo ? 'Demo account' : user.email}</p>
          <p className="mute small">{user.is_demo ? 'No email or password. Deleted when you sign out or after 24 hours.' : `Signed in with ${[user.has_google && 'Google', user.has_password && 'email and password'].filter(Boolean).join(' and ')}`}</p></div>
      </div>
      <div className="card pg-name">
        <label className="field"><span>Display name</span><input id="dname" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
      </div>
      <div className="card pg-pic">
        <h3>Profile picture</h3>
        {googleUrlKnown ? (
          <div className="switch" role="group" aria-label="Picture source" style={{ margin: '.8rem 0' }}>
            <button type="button" aria-pressed={source === 'google'} onClick={() => setSource('google')}>Google photo</button>
            <button type="button" aria-pressed={source === 'generated'} onClick={() => setSource('generated')}>Choose a design</button>
          </div>
        ) : <p className="mute small" style={{ margin: '.4rem 0 .8rem' }}>Sign in with Google to use your Google photo, or pick a design below.</p>}
        {source === 'generated' && <div className="avgrid" role="radiogroup" aria-label="Avatar designs">
          {Array.from({ length: 12 }, (_, i) => (
            <button type="button" key={i} role="radio" aria-checked={seed === i} aria-label={`Design ${i + 1}`} className="avpick" onClick={() => setSeed(i)}>
              <GeneratedAvatar seed={i} name={name || user.email} size={56} />{seed === i && <span className="avcheck"><Icon name="check" size={14} /></span>}
            </button>))}
        </div>}
      </div>
      </div>
      {err && <p className="err">{err}</p>}
      <div><button className="btn primary big" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></div>
      {toast}
    </form>
  )
}
