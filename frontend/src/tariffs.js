/*
 "Pick your electricity company": domestic (home) rates that fill in the bill form. Each preset says
 which regulator order it comes from. Energy charges are telescopic slabs (the first units at the
 first rate, and so on). Not included, because they change month to month or depend on the home:
 fuel or power-purchase surcharges (FPPCA, FPPAS, FAC, PPAC), electricity duty, rebates and state
 subsidies. Checked in December 2026; rates change, so the form always says to compare with the bill.
*/
export const TARIFF_PRESETS = [
  {
    id: 'upcl', name: 'Uttarakhand: UPCL, homes',
    slabs: [[100, 3.65], [200, 5.25], [400, 7.15], [null, 7.80]],
    fixed: kw => (kw <= 1 ? 75 : kw <= 4 ? 85 : 100) * kw,
    fixedText: '₹75 per kW a month up to 1 kW, ₹85 from 1 to 4 kW, ₹100 above 4 kW',
    source: 'UERC tariff order for UPCL, 30 March 2026 (FY 2026-27, unchanged from 2025-26)',
    extra: 'Your bill adds electricity duty and the fuel charge (FPPCA).',
  },
  {
    id: 'up-urban', name: 'Uttar Pradesh: towns and cities, homes',
    slabs: [[150, 5.50], [300, 6.00], [null, 6.50]],
    fixed: kw => 110 * kw,
    fixedText: '₹110 per kW a month',
    source: 'UPERC tariff order, 2 July 2026 (FY 2026-27), in force from 14 July 2026',
    extra: 'Village homes pay less (from ₹3.35 a unit, ₹90 per kW). Your bill adds electricity duty and the fuel charge (FPPAS).',
  },
  {
    id: 'delhi', name: 'Delhi: BSES Rajdhani, BSES Yamuna, Tata Power-DDL, homes',
    slabs: [[200, 3.00], [400, 4.50], [800, 6.50], [1200, 7.00], [null, 8.00]],
    fixed: kw => (kw <= 2 ? 20 : 50) * kw,
    fixedText: '₹20 per kW a month up to 2 kW, ₹50 from 2 to 5 kW (more above 5 kW)',
    source: 'DERC tariff schedule, order of 30 September 2021 (still in force)',
    extra: 'Not included: the PPAC surcharge, and the Delhi government subsidy (no energy charge up to 200 units, half off up to ₹800 from 201 to 400 units, for homes that opted in).',
  },
  {
    id: 'msedcl', name: 'Maharashtra: MSEDCL (Mahavitaran), homes',
    slabs: [[100, 5.56], [300, 12.40], [500, 16.64], [null, 19.13]],
    fixed: () => 130,
    fixedText: '₹130 a month for a single-phase connection',
    source: 'MERC order in Case 75 of 2025, 25 March 2026 (FY 2026-27); energy and wheeling charges together',
    extra: 'Your bill adds electricity duty and the fuel adjustment charge (FAC). Mumbai city has other companies.',
  },
]

/* A preset as the bill form's rates, for a home with this sanctioned load (kW). The tax box is kept. */
export function presetTariff(id, kw = 2, current = {}) {
  const p = TARIFF_PRESETS.find(x => x.id === id)
  if (!p) return null
  return {
    ...current, mode: 'slabs', preset: id,
    slabs: p.slabs.map(([upto, rate]) => ({ upto, rate: String(rate) })),
    fixed: String(Math.round(p.fixed(Math.max(0.5, Number(kw) || 2)))),
  }
}
