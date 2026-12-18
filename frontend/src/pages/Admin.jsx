import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Icon, Skeleton } from '../components/ui.jsx'

export default function Admin() {
  const { user } = useAuth()
  const [stats, setStats] = useState(null)
  const [fb, setFb] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (user.role !== 'admin') return
    api('/api/admin/stats').then(setStats).catch(e => setErr(e.message))
    api('/api/admin/feedback').then(setFb).catch(e => setErr(e.message))
  }, [user.role])
  if (user.role !== 'admin') return <Navigate to="/app" replace />   // the server checks too
  const cats = stats ? Object.entries(stats.by_category).sort((a, b) => b[1] - a[1]) : []
  const maxCat = Math.max(1, ...cats.map(c => c[1]))
  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">Admin</h1><p className="mute">Totals and recent feedback. No emails or names are shown here.</p></div>
      {err && <p className="err">{err}</p>}
      {!stats ? <Skeleton rows={2} height="6rem" /> : <>
        <div className="kpis four">
          <div className="kpi main"><span>Users</span><b>{fmt(stats.users)}</b></div>
          <div className="kpi"><span>Forecasts and plans</span><b>{fmt(stats.forecasts)}</b><em className="mute">{fmt(stats.forecasts_24h)} in the last 24 hours</em></div>
          <div className="kpi"><span>Used a bill or readings</span><b>{fmt(stats.forecasts_with_bill)}</b></div>
          <div className="kpi"><span>Feedback</span><b>{fmt(stats.feedback)}</b><em className="mute">{stats.avg_rating ? `Average rating ${stats.avg_rating.toFixed(1)} of 5` : 'No ratings yet'}, {fmt(stats.feedback_training_opt_in)} allow training</em></div>
        </div>
        <div className="card"><h3>By building type</h3>
          {cats.length === 0 ? <p className="mute">No forecasts yet.</p> : <div className="hbars">{cats.map(([c, n]) => (
            <div key={c} className="hbar"><span>{c}</span><div><i style={{ width: `${(n / maxCat) * 100}%` }} /></div><b>{fmt(n)}</b></div>))}</div>}
        </div>
      </>}
      <div className="card"><h3>Recent feedback</h3>
        {!fb ? <p className="mute">Loading…</p> : fb.items.length === 0 ? <p className="mute">No feedback yet.</p> : (
          <div className="fblist">{fb.items.map(f => (
            <div key={f.id} className="fbrow">
              <span className="stars-ro" aria-label={f.rating ? `${f.rating} of 5` : 'No rating'}>{[1, 2, 3, 4, 5].map(n => <Icon key={n} name="star" size={16} fill={n <= (f.rating || 0)} />)}</span>
              <span className="hmain"><b>{f.category || 'General'}{f.kind === 'plan' ? ' plan' : ''}</b>
                <small className="mute">{new Date(f.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}{f.actual_kwh != null ? `, actual ${fmt(f.actual_kwh)} kWh` : ''}{f.allow_training ? ', may be used for training' : ''}</small>
                {f.comment && <span>{f.comment}</span>}</span>
            </div>))}</div>)}
      </div>
    </div>
  )
}
