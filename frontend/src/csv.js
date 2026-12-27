/* Download a table as a CSV file, made in the browser (nothing goes to the server).
   Cells that start with = + - @ are prefixed with ' so a spreadsheet never runs them as formulas. */
export function csvText(head, rows) {
  const cell = v => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function downloadCsv(name, head, rows) {
  const blob = new Blob(['\ufeff' + csvText(head, rows)], { type: 'text/csv;charset=utf-8' })   // BOM: Excel opens ₹ and Hindi right
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name.replace(/[^\w.\- ]+/g, '').trim() || 'lumora.csv' })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* India's grid: 0.675 kg of CO₂ per unit, the all-India weighted average for FY 2025-26
   (Central Electricity Authority, CO₂ Baseline Database, Version 22.0, August 2026). */
export const GRID_KG_PER_KWH = 0.675
export const co2kg = kwh => kwh * GRID_KG_PER_KWH
