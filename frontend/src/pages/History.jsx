import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { Icon, Skeleton } from '../components/ui.jsx'
import Watt from '../components/Watt.jsx'

export function HistoryRow({ it }) {
  const when = new Date(it.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  const plan = it.kind === 'plan', appl = it.kind === 'appliance', bill = it.kind === 'bill'
  const what = appl ? 'Appliance estimate' : plan ? 'Yearly plan' : bill ? `Bill check, ${it.days} days` : `${it.days}-day forecast${it.used_bill ? ' with your usage' : ''}`
  return (
    <Link to={`/app/history/${it.id}`} className="hrow">
      <span className={'mode-ic sm ' + (plan || appl ? 'cyan' : 'amber')}><Icon name={appl ? 'plug' : plan ? 'plan' : bill ? 'bill' : 'bolt'} size={18} /></span>
      <span className="hmain"><b>{bill && it.category === 'House' ? 'Home' : it.category}{it.location ? `, ${appl ? it.location : it.location.split(',')[0]}` : ''}</b>
        <small className="mute">{what}{it.floor_area_m2 ? `, ${fmt(it.floor_area_m2)} m²` : ''}, {when}</small></span>
      {it.checked ? <span className="badge cyan hbadge">Checked: {fmt(it.checked.wape_pct, 1)}% off</span>
        : it.ready_to_check ? <span className="badge amber hbadge">Ready to check</span> : null}
      <span className="hval narrow">{plan || appl ? `${fmt(it.total_kwh)} kWh/yr` : `${fmt(it.total_kwh)} kWh`}</span>
    </Link>
  )
}

const PAGE = 20
export default function History() {
  const [params] = useSearchParams()
  const [kind, setKind] = useState(params.get('show') === 'check' ? 'check' : 'all')
  const [data, setData] = useState(null)
  const [offset, setOffset] = useState(0)
  const [err, setErr] = useState('')
  useEffect(() => { setData(null); api(`/api/forecasts?limit=${PAGE}&offset=${offset}`).then(setData).catch(e => setErr(e.message)) }, [offset])
  const items = (data?.items || []).filter(i => kind === 'all' || (kind === 'check' ? i.ready_to_check || i.checked : i.kind === kind))
  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">History</h1><p className="mute">Every forecast and plan you have made. Only you can see these.</p></div>
      <div className="switch" role="group" aria-label="Filter">
        {[['all', 'All'], ['forecast', 'Forecasts'], ['bill', 'Bills'], ['plan', 'Plans'], ['appliance', 'Appliances'], ['check', 'Forecast vs actual']].map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      {err && <p className="err">{err}</p>}
      {data === null && !err ? <Skeleton rows={4} /> : items.length === 0 ? (
        <div className="empty card"><Watt mood="look" size={64} /><div><h3>Nothing here yet</h3><p className="mute">Run a forecast or a plan and it will be saved here.</p>
          <div className="cta"><Link className="btn primary" to="/app/forecast">Forecast a building</Link><Link className="btn ghost" to="/app/plan">Plan a building</Link></div></div></div>
      ) : <div className="hist">{items.map(it => <HistoryRow key={it.id} it={it} />)}</div>}
      {data && data.total > PAGE && <div className="pager">
        <button className="btn ghost" disabled={offset === 0} onClick={() => setOffset(o => Math.max(0, o - PAGE))}>Newer</button>
        <span className="mute">{offset + 1} to {Math.min(offset + PAGE, data.total)} of {data.total}</span>
        <button className="btn ghost" disabled={offset + PAGE >= data.total} onClick={() => setOffset(o => o + PAGE)}>Older</button>
      </div>}
    </div>
  )
}
