// Splitting one bill between flatmates: shares always add up to the bill, to the rupee.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acKw, shareText, splitBill } from '../src/split.js'

const sum = rows => rows.reduce((a, r) => a + r.rs, 0)

test('equally, and by days stayed, add up to the bill exactly', () => {
  const eq = splitBill({ amount: 1000, days: 30, people: [{}, {}, {}], method: 'equal' })
  assert.deepEqual(eq.rows.map(r => r.rs).sort(), [333, 333, 334])
  const d = splitBill({ amount: 2288, units: 176, days: 30, people: [{ name: 'A', days: 30 }, { name: 'B', days: 15 }], method: 'days' })
  assert.equal(sum(d.rows), 2288)
  assert.equal(d.rows[0].rs, 1525)                             // two thirds
  assert.equal(d.rows[1].kwh, 58.7)
})

test('by use: whoever runs the AC pays for it; the rest is shared by days', () => {
  const r = splitBill({ amount: 3000, units: 300, days: 30, method: 'use',
    people: [{ name: 'AC room', days: 30, acHours: 6, acTons: 1.5 }, { name: 'Fan room', days: 30 }] })
  assert.equal(sum(r.rows), 3000)
  const acUnits = 30 * 6 * acKw(1.5)                           // about 178 units
  assert.ok(Math.abs(r.rows[0].own - acUnits) < 0.1)
  assert.equal(r.rows[0].kwh + r.rows[1].kwh, 300)
  assert.ok(r.rows[0].rs > 2 * r.rows[1].rs)
  assert.ok(acKw(1.5) > 0.9 && acKw(1.5) < 1.1)                // about a unit an hour, as in the appliance planner
})

test('impossible hours are scaled down, not trusted', () => {
  const r = splitBill({ amount: 1000, units: 100, days: 30, method: 'use', people: [{ acHours: 24 }, { acHours: 24 }] })
  assert.equal(r.note, 'scaled'); assert.equal(sum(r.rows), 1000)
  assert.equal(splitBill({ amount: 1000, days: 30, method: 'use', people: [{}] }).note, 'units')
})

test('a message to paste into WhatsApp', () => {
  const rows = splitBill({ amount: 1200, units: 120, days: 30, people: [{ name: 'Asha' }, { name: 'Ravi' }], method: 'equal' }).rows
  assert.equal(shareText({ amount: 1200, units: 120, days: 30, method: 'equal', rows }),
    'Electricity bill ₹1,200, 120 units, 30 days, split equally:\n• Asha: ₹600 (60 units)\n• Ravi: ₹600 (60 units)')
})
