import test from 'node:test'
import assert from 'node:assert/strict'
import { energyCharge, monthBill, periodBill, tariffReady, yearBills, DAYS_PER_MONTH } from '../src/tariff.js'

const flat = { mode: 'flat', rate: 8, slabs: [], fixed: 100, taxPct: 5 }
const slabs = { mode: 'slabs', rate: '', slabs: [{ upto: 100, rate: 3 }, { upto: 200, rate: 5 }, { upto: null, rate: 7 }], fixed: 0, taxPct: 0 }

test('flat rate', () => {
  assert.equal(energyCharge(250, flat), 2000)
  const b = monthBill(250, flat)
  assert.equal(b.fixed, 100)
  assert.equal(b.tax, 105)           // 5% of (2000 + 100)
  assert.equal(b.total, 2205)
})

test('slabs charge each band at its own rate', () => {
  assert.equal(energyCharge(50, slabs), 150)                    // 50 x 3
  assert.equal(energyCharge(100, slabs), 300)                   // 100 x 3
  assert.equal(energyCharge(150, slabs), 300 + 250)             // 100 x 3 + 50 x 5
  assert.equal(energyCharge(350, slabs), 300 + 500 + 150 * 7)   // 100 x 3 + 100 x 5 + 150 x 7
  assert.equal(energyCharge(0, slabs), 0)
})

test('a short period is pro-rated from a month at the same daily use', () => {
  const week = periodBill(70, 7, slabs)                 // 10 units a day
  const month = monthBill(10 * DAYS_PER_MONTH, slabs)
  assert.ok(Math.abs(week.total - month.total * 7 / DAYS_PER_MONTH) < 1e-9)
})

test('a year of bills adds up', () => {
  const y = yearBills(Array(12).fill(250), flat)
  assert.equal(y.months.length, 12)
  assert.equal(y.total, 2205 * 12)
})

test('readiness checks', () => {
  assert.equal(tariffReady(flat), true)
  assert.equal(tariffReady({ ...flat, rate: '' }), false)
  assert.equal(tariffReady({ ...slabs, slabs: [{ upto: '', rate: 3 }, { upto: null, rate: 5 }] }), false)
  assert.equal(tariffReady(slabs), true)
})
