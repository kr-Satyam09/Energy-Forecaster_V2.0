import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { ApplianceResult, BillResult, ForecastResult, PlanResult } from '../components/results.jsx'
import { Icon, Skeleton } from '../components/ui.jsx'
import Watt from '../components/Watt.jsx'

export default function ForecastView() {
  const { id } = useParams()
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api(`/api/forecasts/${encodeURIComponent(id)}`).then(setR).catch(e => setErr(e.message)) }, [id])
  return (
    <div className="page">
      <div className="page-head"><Link className="btn ghost" to="/app/history"><Icon name="back" /> History</Link></div>
      {err ? <div className="empty card"><Watt mood="sad" size={64} /><div><h3>Not found</h3><p className="mute">{err}</p></div></div>
        : !r ? <Skeleton rows={3} height="7rem" />
        : r.kind === 'plan' ? <PlanResult r={r} area={r.floor_area_m2} place={r.location?.split(',')[0]} /> : r.kind === 'appliance' ? <ApplianceResult r={r} /> : r.kind === 'bill' ? <BillResult r={r} /> : <ForecastResult r={r} />}
    </div>
  )
}
