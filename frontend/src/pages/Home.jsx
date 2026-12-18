import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Avatar, Icon, Skeleton, useTilt } from '../components/ui.jsx'
import Watt from '../components/Watt.jsx'
import { HistoryRow } from './History.jsx'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function Home() {
  const { user } = useAuth()
  const [recent, setRecent] = useState(null)
  useEffect(() => { api('/api/forecasts?limit=4').then(setRecent).catch(() => setRecent({ total: 0, items: [] })) }, [])
  const name = user.display_name || user.email.split('@')[0]
  const t1 = useTilt(), t2 = useTilt()
  return (
    <div className="page rise">
      <div className="hello">
        <span className="hello-av"><Avatar user={user} size={56} /></span>
        <div><p className="mute">{greeting()},</p><h1 className="page-title">{name}</h1></div>
      </div>
      <div className="actions">
        <Link to="/app/forecast" className="action a1" ref={t1}>
          <span className="mode-ic amber"><Icon name="bolt" size={28} /></span>
          <h2>Forecast my building</h2>
          <p className="mute">The next 1 to 14 days, using live weather. Add a bill for your own building.</p>
          <span className="btn primary">Start a forecast</span>
          <svg className="action-art" viewBox="0 0 200 80" aria-hidden="true"><path d="M0 60 C30 60 40 20 70 22 S110 58 140 40 S180 18 200 24" stroke="#FFB547" strokeWidth="2.5" fill="none" className="draw" pathLength="1" /></svg>
        </Link>
        <Link to="/app/plan" className="action a2" ref={t2}>
          <span className="mode-ic cyan"><Icon name="plan" size={28} /></span>
          <h2>Plan a new building</h2>
          <p className="mute">A yearly estimate, month by month, for a building that does not exist yet.</p>
          <span className="btn ghost">Start a plan</span>
          <svg className="action-art" viewBox="0 0 200 80" aria-hidden="true">{[20, 34, 46, 58, 52, 40, 28, 22, 30, 44, 56, 38].map((h, i) => <rect key={i} x={6 + i * 16} y={80 - h} width="10" height={h} rx="2" fill="#5CE1E6" opacity=".55" className="pop" style={{ animationDelay: `${i * 0.04}s` }} />)}</svg>
        </Link>
      </div>
      <section className="recent">
        <div className="sec-head"><h2>Recent</h2>{recent?.total > 0 && <Link to="/app/history">See all {fmt(recent.total)}</Link>}</div>
        {recent === null ? <Skeleton rows={2} /> : recent.items.length === 0 ? (
          <div className="empty card"><Watt mood="idle" size={64} /><div><h3>No forecasts yet</h3><p className="mute">Your forecasts and plans will appear here, so you can come back to them any time.</p></div></div>
        ) : <div className="hist">{recent.items.map(it => <HistoryRow key={it.id} it={it} />)}</div>}
      </section>
      <Link className="notice info tip appl-link" to="/app/appliances">
        <Icon name="plug" size={18} /><span>Know which appliances you’ll use? Try the <b>appliance planner</b> for units and the bill, for any building, including homes.</span></Link>
      <div className="notice info tip"><Icon name="info" size={18} /><span>Tip: on most electricity bills, “units consumed” means kWh. One unit is one kWh.</span></div>
    </div>
  )
}
