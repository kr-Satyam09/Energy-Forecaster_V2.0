/*
 Split one electricity bill between flatmates, PG or hostel rooms. Worked out on the device only:
 names never leave the browser.

   equal  - the same share each
   days   - by days stayed (someone away for a week pays less)
   use    - what each person's own AC and room heater used, by hours a day; everything else
            (fridge, lights, fans, geyser, the common areas) shared by days stayed

 AC power per hour of use follows the appliance planner (BEE 3-star split AC on a hot summer day:
 halfway between the label's average and full power), so the two tools agree.
*/
const KW_PER_TON = 3.4, LABEL_LOAD = 774 / 1600, ISEER_3STAR = 4.65, FULL_POWER_EER = 0.76
export const acKw = tons => (tons * KW_PER_TON * (LABEL_LOAD / ISEER_3STAR + 1 / (ISEER_3STAR * FULL_POWER_EER))) / 2
export const HEATER_KW = 2

/* Whole rupees that add up exactly to the bill: round down, then give the leftover rupees to the
   largest remainders. */
function wholeRupees(shares, total) {
  const floor = shares.map(Math.floor)
  let left = Math.round(total) - floor.reduce((a, b) => a + b, 0)
  const order = shares.map((s, i) => [s - Math.floor(s), i]).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) { if (left <= 0) break; floor[i] += 1; left -= 1 }
  return floor
}

export function splitBill({ amount, units, days, people, method }) {
  const A = Number(amount), U = Number(units) || null, D = Math.max(1, Number(days) || 30)
  const ppl = people.map((p, i) => ({ ...p, name: (p.name || '').trim() || `Person ${i + 1}`, days: Math.min(D, Math.max(0, Number(p.days ?? D))) }))
  if (!(A > 0) || !ppl.length) return { rows: [], note: null }
  let weights, own = ppl.map(() => 0), note = null
  if (method === 'equal') weights = ppl.map(() => 1)
  else if (method === 'days') weights = ppl.map(p => p.days)
  else {
    if (!U) return { rows: [], note: 'units' }
    own = ppl.map(p => p.days * ((Number(p.acHours) || 0) * acKw(Number(p.acTons) || 1.5) + (Number(p.heaterHours) || 0) * HEATER_KW))
    const ownTotal = own.reduce((a, b) => a + b, 0)
    if (ownTotal > U * 0.95) {                  // more than the whole bill: hours are too high, scale them down
      const k = (U * 0.9) / ownTotal
      own = own.map(x => x * k)
      note = 'scaled'
    }
    const common = U - own.reduce((a, b) => a + b, 0)
    const pd = ppl.reduce((a, p) => a + p.days, 0) || 1
    weights = ppl.map((p, i) => own[i] + (common * p.days) / pd)
  }
  const wsum = weights.reduce((a, b) => a + b, 0)
  if (!(wsum > 0)) return { rows: [], note: 'days' }
  const rs = wholeRupees(weights.map(w => (A * w) / wsum), A)
  return {
    rows: ppl.map((p, i) => ({ name: p.name, kwh: U ? Math.round(((U * weights[i]) / wsum) * 10) / 10 : null, own: Math.round(own[i] * 10) / 10, rs: rs[i] })),
    note,
  }
}

export function shareText({ amount, units, days, method, rows }) {
  const how = { equal: 'equally', days: 'by days stayed', use: 'by use (own AC and heater hours; the rest by days stayed)' }[method]
  const head = `Electricity bill ₹${Number(amount).toLocaleString('en-IN')}${units ? `, ${Number(units).toLocaleString('en-IN')} units` : ''}, ${days} days, split ${how}:`
  return [head, ...rows.map(r => `• ${r.name}: ₹${r.rs.toLocaleString('en-IN')}${r.kwh != null ? ` (${r.kwh.toLocaleString('en-IN')} units)` : ''}`)].join('\n')
}
