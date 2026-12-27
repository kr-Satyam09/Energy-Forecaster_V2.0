import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { BarChart, Legend, LineChart, Numbers } from '../components/charts.jsx'
import { useTariff } from '../components/insights.jsx'
import { Icon, Skeleton } from '../components/ui.jsx'
import { co2kg } from '../csv.js'
import { DAYS_PER_MONTH, monthBill, rupees } from '../tariff.js'

/* Two saved results side by side: before and after LED, an office against a school, this month's
   bill against last month's. Different kinds are compared by their average units a day. */
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const KIND = { forecast: 'Forecast', plan: 'Yearly plan', appliance: 'Appliance estimate', bill: 'Bill check' }
const perDay = r => (r.kind === 'bill' ? r.per_day : r.kind === 'plan' || r.kind === 'appliance' ? r.total_kwh / 365 : r.total_kwh / r.days.length)
const title = r => `${KIND[r.kind] || 'Result'}: ${r.category === 'House' ? 'Home' : r.category}${r.location ? `, ${String(r.location).split(',')[0]}` : ''}`
const when = r => new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export default function Compare() {
  const [q] = useSearchParams()
  const [pair, setPair] = useState(null)
  const [err, setErr] = useState('')
  const [tf, , ready] = useTariff()
  useEffect(() => {
    const a = q.get('a'), b = q.get('b')
    if (!a || !b) { setErr('Choose two results in History to compare.'); return }
    Promise.all([api(`/api/forecasts/${a}`), api(`/api/forecasts/${b}`)]).then(setPair).catch(e => setErr(e.message))
  }, [q])
  if (err) return <div className="page"><p className="err" role="alert">{err}</p><Link className="btn ghost" to="/app/history">Back to History</Link></div>
  if (!pair) return <div className="page"><Skeleton rows={4} /></div>
  const [A, B] = pair
  const da = perDay(A), db = perDay(B)
  const diff = da > 0 ? ((db - da) / da) * 100 : 0
  const names = ['A: ' + title(A), 'B: ' + title(B)]
  const month = d => d * DAYS_PER_MONTH
  const rows = [
    ['Units a day', fmt(da, 1), fmt(db, 1)],
    ['Units a month', fmt(month(da)), fmt(month(db))],
    ...(ready ? [['Bill a month, at your rates', rupees(monthBill(month(da), tf).total), rupees(monthBill(month(db), tf).total)]] : []),
    ['CO₂ a month (kg)', fmt(co2kg(month(da))), fmt(co2kg(month(db)))],
  ]
  let chart = null
  if (A.kind === 'forecast' && B.kind === 'forecast') {
    const n = Math.max(A.days.length, B.days.length)
    const pad = r => [...r.days.map(d => d.kwh), ...Array(n - r.days.length).fill(null)]
    chart = <><LineChart label="Units each day, A and B" x={[...Array(n).keys()].map(i => i + 1)} xFormat={i => `Day ${i}`}
      series={[{ name: 'A', values: pad(A) }, { name: 'B', values: pad(B) }]} yFormat={v => fmt(v)} height={230} /><Legend items={names} /></>
  } else if (A.months && B.months) {
    chart = <><BarChart label="Units each month, A and B" categories={MONTH}
      series={[{ name: 'A', values: A.months.map(m => m.kwh) }, { name: 'B', values: B.months.map(m => m.kwh) }]} yFormat={v => fmt(v)} height={230} /><Legend items={names} /></>
  } else {
    chart = <><BarChart label="Average units a day" categories={['A', 'B']} series={[{ name: 'Units a day', values: [da, db] }]} yFormat={v => fmt(v, 1)} height={200} />
      <p className="mute small">Different kinds of result, so they are compared by their average units a day.</p></>
  }
  return (
    <div className="page rise compare">
      <div className="page-head"><Link className="btn ghost" to="/app/history"><Icon name="back" /> History</Link><h1 className="page-title">Compare two results</h1></div>
      <div className="cmp-cards">
        {[A, B].map((r, i) => (
          <Link key={i} to={`/app/history/${r.forecast_id}`} className="card cmp-card">
            <span className="cmp-tag" style={{ background: `var(--s${i + 1})` }}>{i ? 'B' : 'A'}</span>
            <b>{title(r)}</b><span className="mute small">{when(r)}{r.floor_area_m2 ? `, ${fmt(r.floor_area_m2)} m²` : ''}</span>
            <span className="cmp-big">{fmt(i ? db : da, 1)} <small>units a day</small></span>
          </Link>))}
      </div>
      <div className="card">
        <p className="cmp-say">{Math.abs(diff) < 1 ? 'A and B use about the same each day.' : `B uses ${fmt(Math.abs(diff), Math.abs(diff) < 10 ? 1 : 0)}% ${diff < 0 ? 'less' : 'more'} than A each day: about ${fmt(Math.abs(month(db) - month(da)))} units a month${ready ? `, ${rupees(Math.abs(monthBill(month(db), tf).total - monthBill(month(da), tf).total))} a month at your rates` : ''}.`}</p>
        {chart}
        <Numbers caption="Show the numbers" head={['', 'A', 'B']} rows={rows} />
      </div>
    </div>
  )
}
