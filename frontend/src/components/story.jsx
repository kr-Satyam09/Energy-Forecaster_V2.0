import React from 'react'
import { fmt } from '../api.js'
import { periodBill, rupees, yearBills } from '../tariff.js'
import { useTariff } from './insights.jsx'
import Watt from './Watt.jsx'

/*
 The result in plain words, at the top of every result, with Watt reacting to it.
 Everything here is worked out from the numbers on the page; nothing new is claimed.
*/
const DAY = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const HOT_C = 38                  // a day this hot means cooling will push use up

function Story({ mood, title, lines, tone = '' }) {
  return (
    <section className={'story card ' + tone} aria-label="Summary">
      <Watt mood={mood} size={68} className="story-watt" />
      <div className="story-text">
        <h2>{title}</h2>
        {lines.filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
      </div>
    </section>
  )
}

export function ForecastStory({ r, cmp }) {
  const [t, , ready] = useTariff()
  const n = r.days.length
  const peak = r.days.reduce((a, d) => (d.kwh > a.kwh ? d : a), r.days[0])
  const hottest = r.days.reduce((a, d) => ((d.temp_max ?? -99) > (a.temp_max ?? -99) ? d : a), r.days[0])
  const hot = hottest.temp_max != null && hottest.temp_max >= HOT_C
  const cost = ready ? periodBill(r.total_kwh, n, t).total : null
  let mood = hot ? 'hot' : 'happy', title = `About ${fmt(r.total_kwh)} units over the next ${n} ${n === 1 ? 'day' : 'days'}`, tone = ''
  if (cmp?.wape_pct != null) {
    const close = cmp.wape_pct <= 15
    mood = close ? 'cheer' : 'sad'; tone = close ? 'good' : 'bad'
    title = close ? `Close! The forecast was off by only ${fmt(cmp.wape_pct, 1)}% on average` : `The forecast was off by ${fmt(cmp.wape_pct, 1)}% on average`
  }
  return <Story mood={mood} tone={tone} title={title} lines={[
    `That’s about ${fmt(r.total_kwh / n)} units (kWh) a day, most likely between ${fmt(r.total_low)} and ${fmt(r.total_high)} in total.${cost != null ? ` At your rates, about ${rupees(cost)}.` : ''}`,
    `The busiest day should be ${DAY(peak.date)}, at about ${fmt(peak.kwh)} units.`,
    hot && `Hot days ahead: up to ${Math.round(hottest.temp_max)} °C on ${DAY(hottest.date)}. Fans and air conditioning will push use up.`,
    r.mode === 'typical' && 'This is the typical use for buildings like yours. Add last month’s bill next time and the forecast gets about four times closer.',
    cost == null && 'Add your electricity rate below to see this in rupees.',
  ]} />
}

export function PlanStory({ r, area, place }) {
  const [t, , ready] = useTariff()
  const peak = r.months.reduce((a, m) => (m.kwh > a.kwh ? m : a), r.months[0])
  const cost = ready ? yearBills(r.months.map(m => m.kwh), t).total : null
  return <Story mood="happy" title={`About ${fmt(r.total_kwh)} units a year`} lines={[
    `${/^[aeiou]/i.test(r.category) ? 'An' : 'A'} ${r.category.toLowerCase()} building of ${fmt(area)} m²${place ? ` in ${place}` : ''} would use about ${fmt(r.total_kwh / 12)} units (kWh) a month.${cost != null ? ` At your rates that’s about ${rupees(cost / 12)} a month, ${rupees(cost)} a year.` : ''}`,
    `Most buildings like it use between ${fmt(r.total_low)} and ${fmt(r.total_high)} units a year. How it is run matters more than its size.`,
    `The busiest month should be ${MONTH[peak.month - 1]}${peak.temp_mean != null ? `, when it averages ${Math.round(peak.temp_mean)} °C` : ''}.`,
    cost == null && 'Add your electricity rate below to see this in rupees.',
  ]} />
}

export function ApplianceStory({ r }) {
  const [t, , ready] = useTariff()
  const top = r.breakdown[0]
  const cost = ready ? yearBills(r.months.map(m => m.kwh), t).total : null
  // the biggest saving from a higher star rating, if any
  const best = r.breakdown.filter(b => b.stars).map(b => {
    const top5 = Object.keys(b.stars.kwh_year).sort().pop()
    return { b, save: b.kwh_year - b.stars.kwh_year[top5], star: top5 }
  }).sort((a, b) => b.save - a.save)[0]
  return <Story mood={best && best.save > r.total_kwh * 0.05 ? 'think' : 'happy'} title={`About ${fmt(r.total_kwh / 12)} units a month`}
    lines={[
      `These appliances would use about ${fmt(r.total_kwh)} units (kWh) a year.${cost != null ? ` At your rates, about ${rupees(cost / 12)} a month.` : ''}`,
      top && `The biggest user is the ${top.name.toLowerCase()}: ${Math.round(top.share * 100)}% of the total.`,
      best && best.save >= 1 && `Choosing a ${best.star} star ${best.b.name.toLowerCase()} would save about ${fmt(best.save)} units a year.`,
      cost == null && 'Add your electricity rate below to see this in rupees.',
    ]} />
}

const VERDICT = {
  low: { mood: 'cheer', tone: 'good', title: 'Your bill is lower than most similar homes' },
  normal: { mood: 'happy', tone: 'good', title: 'Your bill looks normal' },
  a_bit_high: { mood: 'think', tone: '', title: 'Your bill is a bit high' },
  high: { mood: 'sad', tone: 'bad', title: 'Your bill is high' },
}
export function BillStory({ r }) {
  const v = VERDICT[r.verdict]
  const who = r.compared_with.kind === 'home' ? r.compared_with.label.toLowerCase() : `${r.category.toLowerCase()} buildings of this size`
  const title = r.compared_with.kind === 'home' ? v.title : v.title.replace('homes', 'buildings')
  return <Story mood={v.mood} tone={v.tone} title={title} lines={[
    `You used ${fmt(r.units)} units (kWh) in ${r.days} days: about ${fmt(r.per_day, 1)} a day, or ${fmt(r.per_month)} a month.`,
    `That’s more than about ${r.position}% of ${who}. Half of them use between ${fmt(r.typical_per_month.p25)} and ${fmt(r.typical_per_month.p75)} units a month.`,
    r.rate != null && `You paid about ${rupees(r.rate, 2)} per unit, including fixed charges and taxes.`,
    r.plan && (Math.abs(r.plan.gap_pct) <= 15 ? `Your appliance list explains almost all of it (${fmt(r.plan.units)} of ${fmt(r.units)} units).`
      : r.plan.gap_pct > 0 ? `Your appliance list explains only ${fmt(r.plan.units)} of ${fmt(r.units)} units. See the likely reasons below.`
        : `Your appliance list expects more (${fmt(r.plan.units)} units) than the bill shows.`),
  ]} />
}
