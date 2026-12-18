// Electricity bill maths. Rates are entered by the user from their own bill:
// either one rate per unit, or slabs (first N units at one rate, the next at another...),
// plus a fixed monthly charge and tax/duty as a percentage. 1 unit = 1 kWh.
export const DAYS_PER_MONTH = 30.44
export const DEFAULT_TARIFF = { mode: 'flat', rate: '', slabs: [{ upto: 100, rate: '' }, { upto: 200, rate: '' }, { upto: null, rate: '' }], fixed: '', taxPct: '' }

const num = v => (v === '' || v === null || v === undefined ? NaN : Number(v))
export function tariffReady(t) {
  if (!t) return false
  if (t.mode === 'flat') return num(t.rate) >= 0
  return t.slabs.length > 0 && t.slabs.every(s => num(s.rate) >= 0) && t.slabs.slice(0, -1).every(s => num(s.upto) > 0)
}

export function energyCharge(units, t) {
  if (t.mode === 'flat') return units * num(t.rate)
  let left = units, prev = 0, cost = 0
  for (const s of t.slabs) {
    const cap = s.upto === null || s.upto === '' ? Infinity : num(s.upto)
    const inSlab = Math.max(0, Math.min(left, cap - prev))
    cost += inSlab * num(s.rate)
    left -= inSlab
    prev = cap
    if (left <= 0) break
  }
  return cost
}

export function monthBill(units, t) {
  const energy = energyCharge(Math.max(0, units), t)
  const fixed = num(t.fixed) || 0
  const tax = (energy + fixed) * ((num(t.taxPct) || 0) / 100)
  return { energy, fixed, tax, total: energy + fixed + tax }
}

// A forecast covers a few days: work out the bill for a month used at the same rate, then pro-rate it.
export function periodBill(units, days, t) {
  const m = monthBill((units / days) * DAYS_PER_MONTH, t)
  const k = days / DAYS_PER_MONTH
  return { energy: m.energy * k, fixed: m.fixed * k, tax: m.tax * k, total: m.total * k }
}

export function yearBills(monthlyUnits, t) {
  const months = monthlyUnits.map(u => monthBill(u, t))
  return { months, total: months.reduce((a, m) => a + m.total, 0) }
}

const KEY = 'ef-tariff'
export function loadTariff() { try { return { ...DEFAULT_TARIFF, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return { ...DEFAULT_TARIFF } } }
export function saveTariff(t) { try { localStorage.setItem(KEY, JSON.stringify(t)) } catch { /* storage may be blocked */ } }
export const rupees = (v, d = 0) => '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d })
