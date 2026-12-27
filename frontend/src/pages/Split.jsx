import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fmt } from '../api.js'
import { useT } from '../i18n.js'
import BillReader from '../components/BillReader.jsx'
import { Icon } from '../components/ui.jsx'
import { acKw, shareText, splitBill } from '../split.js'

/*
 Split one bill fairly between flatmates, PG or hostel rooms. Everything happens on this device:
 nothing here is sent to the server, and the names are not saved.
*/
const METHODS = [
  ['equal', 'Equally', 'Everyone pays the same.'],
  ['days', 'By days stayed', 'Someone away for a week pays less.'],
  ['use', 'By use', 'Each person’s own AC and heater hours, the rest by days stayed.'],
]
const blank = (n, days) => ({ name: '', days, acHours: 0, acTons: 1.5, heaterHours: 0, key: n })

export default function Split() {
  const t = useT()
  const [q] = useSearchParams()
  const [bill, setBill] = useState({ amount: q.get('amount') || '', units: q.get('units') || '', days: q.get('days') || '30' })
  const [method, setMethod] = useState('equal')
  const [people, setPeople] = useState(() => [blank(1, Number(q.get('days')) || 30), blank(2, Number(q.get('days')) || 30)])
  const [copied, setCopied] = useState(false)
  useEffect(() => { document.title = t('Split a bill') }, [t])
  const setP = (i, k, v) => setPeople(ps => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)))
  const setDays = v => { setBill(b => ({ ...b, days: v })); setPeople(ps => ps.map(p => (Number(p.days) === Number(bill.days) ? { ...p, days: v } : p))) }
  const res = splitBill({ ...bill, people, method })
  const copy = async () => {
    const text = shareText({ ...bill, method, rows: res.rows })
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { setCopied(false) }
  }
  const fromBill = r => setBill(b => ({
    amount: r.amount != null ? String(r.amount) : b.amount, units: r.units != null ? String(r.units) : b.units,
    days: r.start && r.end ? String(Math.round((new Date(r.end) - new Date(r.start)) / 864e5) + 1) : b.days,
  }))

  return (
    <div className="page rise split">
      <div className="page-head"><h1 className="page-title">{t('Split a bill')}</h1>
        <p className="mute">{t('For flats, PGs and hostels: share one electricity bill fairly. Worked out on this device; the names are not saved anywhere.')}</p></div>
      <div className="card step-card">
        <h2>{t('The bill')}</h2>
        <BillReader onUse={fromBill} />
        <div className="row3 top">
          <label className="field"><span>{t('Amount to pay (₹)')}</span><input id="split-amount" type="number" min="0" step="any" inputMode="decimal" value={bill.amount} onChange={e => setBill(b => ({ ...b, amount: e.target.value }))} placeholder="For example 2288" /></label>
          <label className="field"><span>{t('Units (kWh)')}{method !== 'use' && <small className="mute"> {t('(optional)')}</small>}</span><input id="split-units" type="number" min="0" step="any" inputMode="decimal" value={bill.units} onChange={e => setBill(b => ({ ...b, units: e.target.value }))} placeholder="For example 176" /></label>
          <label className="field"><span>{t('Days in the bill')}</span><input id="split-days" type="number" min="1" max="92" value={bill.days} onChange={e => setDays(e.target.value)} /></label>
        </div>

        <h2 className="h2-gap">{t('How should it be split?')}</h2>
        <div className="opt-cards" role="radiogroup" aria-label={t('How should it be split?')}>
          {METHODS.map(([k, name, help]) => (
            <button key={k} type="button" role="radio" aria-checked={method === k} className="choice" onClick={() => setMethod(k)}>
              <b>{t(name)}</b><span className="mute">{t(help)}</span></button>))}
        </div>

        <h2 className="h2-gap">{t('Who shares it?')}</h2>
        <div className="split-people">
          {people.map((p, i) => (
            <fieldset key={p.key} className="split-person">
              <legend className="sr-only">{p.name || `${t('Person')} ${i + 1}`}</legend>
              <label className="field"><span>{t('Name')}</span><input value={p.name} maxLength={30} placeholder={`${t('Person')} ${i + 1}`} onChange={e => setP(i, 'name', e.target.value)} /></label>
              {method !== 'equal' && <label className="field"><span>{t('Days stayed')}</span><input type="number" min="0" max={bill.days} value={p.days} onChange={e => setP(i, 'days', e.target.value)} /></label>}
              {method === 'use' && <>
                <label className="field"><span>{t('Own AC, hours a day')}</span><input type="number" min="0" max="24" step="0.5" value={p.acHours} onChange={e => setP(i, 'acHours', e.target.value)} /></label>
                <label className="field"><span>{t('AC size')}</span><select value={p.acTons} onChange={e => setP(i, 'acTons', e.target.value)}>
                  <option value="1">1 ton</option><option value="1.5">1.5 ton</option><option value="2">2 ton</option></select></label>
                <label className="field"><span>{t('Room heater, hours a day')}</span><input type="number" min="0" max="24" step="0.5" value={p.heaterHours} onChange={e => setP(i, 'heaterHours', e.target.value)} /></label>
              </>}
              {people.length > 2 && <button type="button" className="iconbtn" aria-label={`${t('Remove')} ${p.name || `${t('Person')} ${i + 1}`}`} onClick={() => setPeople(ps => ps.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button>}
            </fieldset>))}
        </div>
        {people.length < 12 && <button type="button" className="btn ghost sm" onClick={() => setPeople(ps => [...ps, blank(Date.now(), Number(bill.days) || 30)])}>+ {t('Add a person')}</button>}
        {method === 'use' && <p className="mute small">{t('An AC uses about this much each hour it runs:')} 1 ton {fmt(acKw(1), 1)}, 1.5 ton {fmt(acKw(1.5), 1)}, 2 ton {fmt(acKw(2), 1)} {t('units (3-star, hot day). A room heater uses 2 units an hour.')}</p>}
      </div>

      <div className="card split-out" aria-live="polite">
        <h2>{t('Who pays what')}</h2>
        {res.note === 'units' ? <p className="mute">{t('Add the units (kWh) from the bill to split by use.')}</p>
          : !res.rows.length ? <p className="mute">{t('Enter the amount to pay to see the split.')}</p>
            : <>
              <div className="table-wrap"><table className="split-table">
                <thead><tr><th scope="col">{t('Name')}</th>{res.rows[0].kwh != null && <th scope="col">{t('Units')}</th>}<th scope="col">{t('Pays')}</th></tr></thead>
                <tbody>{res.rows.map((r, i) => <tr key={i}><th scope="row">{r.name}</th>{r.kwh != null && <td>{fmt(r.kwh, r.kwh < 100 ? 1 : 0)}</td>}<td><b>₹{fmt(r.rs)}</b></td></tr>)}</tbody>
                <tfoot><tr><th scope="row">{t('Total')}</th>{res.rows[0].kwh != null && <td>{fmt(Number(bill.units))}</td>}<td><b>₹{fmt(res.rows.reduce((a, r) => a + r.rs, 0))}</b></td></tr></tfoot>
              </table></div>
              {res.note === 'scaled' && <p className="notice"><Icon name="alert" size={18} /><span>{t('The AC and heater hours add up to more than the whole bill, so they were scaled down. Check the hours.')}</span></p>}
              <button type="button" className="btn primary" onClick={copy}><Icon name="check" size={18} /> {copied ? t('Copied') : t('Copy for WhatsApp')}</button>
            </>}
      </div>
    </div>
  )
}
