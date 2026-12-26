// The "do these units make sense?" check under the bill fields.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unitsWarning } from '../src/sanity.js'

test('a home: 1 unit in a month is too low, 9,000 too high, 150 fine', () => {
  assert.equal(unitsWarning({ units: 1, days: 30, home: true }).kind, 'low')
  assert.equal(unitsWarning({ units: 9000, days: 30, home: true }).kind, 'high')
  assert.equal(unitsWarning({ units: 150, days: 30, home: true }), null)
  assert.equal(unitsWarning({ units: 16, days: 30, home: true }), null)            // 0.53 a day: a nearly empty flat, allowed
})

test('other buildings are judged per m² a year; nothing is said until the numbers are there', () => {
  assert.equal(unitsWarning({ units: 2, days: 30, home: false, area: 2000 }).kind, 'low')
  assert.equal(unitsWarning({ units: 500000, days: 30, home: false, area: 100 }).kind, 'high')
  assert.equal(unitsWarning({ units: 31000, days: 30, home: false, area: 2500 }), null)
  assert.equal(unitsWarning({ units: 2, days: 30, home: false, area: '' }), null)
  assert.equal(unitsWarning({ units: '', days: 30, home: true }), null)
})
