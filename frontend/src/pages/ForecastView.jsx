import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { ApplianceResult, ForecastResult, PlanResult } from '../components/results.jsx'
import { Icon } from '../components/ui.jsx'

export default function ForecastView() {
  const { id } = useParams()
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api(`/api/forecasts/${encodeURIComponent(id)}`).then(setR).catch(e => setErr(e.message)) }, [id])
  return (
    <div className="page">
      <div className="page-head"><Link className="btn ghost" to="/app/history"><Icon name="back" /> History</Link></div>
      {err ? <div className="empty card"><Icon name="alert" size={28} /><div><h3>Not found</h3><p className="mute">{err}</p></div></div>
        : !r ? <p className="mute">Loading…</p>
        : r.kind === 'plan' ? <PlanResult r={r} area={r.floor_area_m2} /> : r.kind === 'appliance' ? <ApplianceResult r={r} /> : <ForecastResult r={r} />}
    </div>
  )
}
