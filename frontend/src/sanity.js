/*
 Do a bill's units make sense for this building? Checked as the person types, so a typo or a
 misread photo ("1 unit in a month") is caught before it turns into a confident wrong answer.
 The same limits as the server (backend/app/billcheck.py): a home uses 0.5 to 60 units a day
 (a fridge alone uses about 1); other buildings 10 to 2,000 kWh per m² a year, the range of the
 buildings the model learned from. Outside these we warn; we never block.
*/
export const HOME_MIN_PER_DAY = 0.5
export const HOME_MAX_PER_DAY = 60
export const EUI_RANGE = [10, 2000]

export function unitsWarning({ units, days, home, area }) {
  const u = Number(units), d = Number(days)
  if (!(u > 0) || !(d >= 1)) return null
  const perDay = u / d
  if (home) return perDay < HOME_MIN_PER_DAY ? { kind: 'low', perDay } : perDay > HOME_MAX_PER_DAY ? { kind: 'high', perDay } : null
  const a = Number(area)
  if (!(a >= 10)) return null
  const eui = (perDay * 365) / a
  return eui < EUI_RANGE[0] ? { kind: 'low', perDay, eui } : eui > EUI_RANGE[1] ? { kind: 'high', perDay, eui } : null
}
