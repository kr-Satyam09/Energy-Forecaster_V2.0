import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { Icon, Skeleton } from '../components/ui.jsx'
import Watt from '../components/Watt.jsx'

/* A tiny picture of each saved result: a line of the days ahead, twelve bars for a year,
   or, for a bill, where it sat among similar homes. It draws itself once the row is on screen. */
export function Spark({ s }) {
  if (!s) return null
  if (s.kind === 'position') {
    return <span className={'hspark pos ' + (s.verdict || '')} aria-hidden="true"><i className="hs-track" /><i className="hs-dot" style={{ left: `${Math.min(97, Math.max(3, s.value))}%` }} /></span>
  }
  const v = s.values || []
  if (v.length < 2) return null
  const W = 96, H = 30, P = 3
  const max = Math.max(...v), min = s.kind === 'months' ? 0 : Math.min(...v)
  const lo = s.kind === 'months' ? 0 : min - (max - min) * 0.35, span = max - lo || 1
  const y = k => H - P - ((k - lo) / span) * (H - 2 * P)
  if (s.kind === 'months') {
    const bw = W / v.length
    return (
      <svg className="hspark bars" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {v.map((k, i) => <rect key={i} x={i * bw + bw * 0.18} y={y(k)} width={bw * 0.64} height={Math.max(1, H - P - y(k))} rx="1.5" style={{ animationDelay: `${i * 40}ms` }} />)}
      </svg>)
  }
  const pts = v.map((k, i) => [P + (i * (W - 2 * P)) / (v.length - 1), y(k)])
  const line = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
  const top = v.indexOf(max)
  return (
    <svg className="hspark line" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path className="hs-area" d={`${line} L${W - P},${H} L${P},${H} Z`} />
      <path className="hs-line" d={line} pathLength="1" />
      <circle className="hs-top" cx={pts[top][0]} cy={pts[top][1]} r="2.6" />
    </svg>)
}

export function HistoryRow({ it, still = false }) {
  const when = new Date(it.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  const plan = it.kind === 'plan', appl = it.kind === 'appliance', bill = it.kind === 'bill'
  const what = appl ? 'Appliance estimate' : plan ? 'Yearly plan' : bill ? `Bill check, ${it.days} days` : `${it.days}-day forecast${it.used_bill ? ' with your usage' : ''}`
  return (
    <Link to={`/app/history/${it.id}`} className="hrow" onClick={still ? e => e.preventDefault() : undefined} tabIndex={still ? -1 : undefined}>
      <span className={'mode-ic sm ' + (plan || appl ? 'cyan' : 'amber')}><Icon name={appl ? 'plug' : plan ? 'plan' : bill ? 'bill' : 'bolt'} size={18} /></span>
      <span className="hmain"><b>{bill && it.category === 'House' ? 'Home' : it.category}{it.location ? `, ${appl ? it.location : it.location.split(',')[0]}` : ''}</b>
        <small className="mute">{what}{it.floor_area_m2 ? `, ${fmt(it.floor_area_m2)} m²` : ''}, {when}</small></span>
      <Spark s={it.spark} />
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
  const [picking, setPicking] = useState(false)          // "Compare two": tick two rows
  const [picked, setPicked] = useState([])
  const nav = useNavigate()
  const pick = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id].slice(-2)))
  useEffect(() => { setData(null); api(`/api/forecasts?limit=${PAGE}&offset=${offset}`).then(setData).catch(e => setErr(e.message)) }, [offset])
  const items = (data?.items || []).filter(i => kind === 'all' || (kind === 'check' ? i.ready_to_check || i.checked : i.kind === kind))
  return (
    <div className="page rise">
      <div className="page-head"><h1 className="page-title">History</h1><p className="mute">Every forecast and plan you have made. Only you can see these.</p></div>
      <div className="switch" role="group" aria-label="Filter">
        {[['all', 'All'], ['forecast', 'Forecasts'], ['bill', 'Bills'], ['plan', 'Plans'], ['appliance', 'Appliances'], ['check', 'Forecast vs actual']].map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      <div className="compare-bar">
        <button type="button" className="btn ghost sm" aria-pressed={picking} onClick={() => { setPicking(v => !v); setPicked([]) }}>{picking ? 'Cancel' : 'Compare two'}</button>
        {picking && <span className="mute small" role="status">{picked.length < 2 ? `Tick ${2 - picked.length} more ${picked.length === 1 ? 'result' : 'results'} to compare.` : 'Ready.'}</span>}
        {picking && picked.length === 2 && <button type="button" className="btn primary sm" onClick={() => nav(`/app/compare?a=${picked[0]}&b=${picked[1]}`)}>Compare these two</button>}
      </div>
      {err && <p className="err">{err}</p>}
      {data === null && !err ? <Skeleton rows={4} /> : items.length === 0 ? (
        <div className="empty card"><Watt mood="look" size={64} /><div><h3>Nothing here yet</h3><p className="mute">Run a forecast or a plan and it will be saved here.</p>
          <div className="cta"><Link className="btn primary" to="/app/forecast">Forecast a building</Link><Link className="btn ghost" to="/app/plan">Plan a building</Link></div></div></div>
      ) : <div className="hist">{items.map(it => (picking
        ? <label key={it.id} className={'hpick' + (picked.includes(it.id) ? ' on' : '')}><input type="checkbox" checked={picked.includes(it.id)} onChange={() => pick(it.id)} aria-label={`Compare ${it.category}, ${it.kind}`} /><HistoryRow it={it} still /></label>
        : <HistoryRow key={it.id} it={it} />))}</div>}
      {data && data.total > PAGE && <div className="pager">
        <button className="btn ghost" disabled={offset === 0} onClick={() => setOffset(o => Math.max(0, o - PAGE))}>Newer</button>
        <span className="mute">{offset + 1} to {Math.min(offset + PAGE, data.total)} of {data.total}</span>
        <button className="btn ghost" disabled={offset + PAGE >= data.total} onClick={() => setOffset(o => o + PAGE)}>Older</button>
      </div>}
    </div>
  )
}
