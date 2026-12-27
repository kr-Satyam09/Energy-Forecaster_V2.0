// The electricity-company presets: slab bills match the published examples.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TARIFF_PRESETS, presetTariff } from '../src/tariffs.js'
import { energyCharge, monthBill, tariffReady } from '../src/tariff.js'

test('every preset fills a ready slab tariff with a source', () => {
  for (const p of TARIFF_PRESETS) {
    const t = presetTariff(p.id, 2, { taxPct: '5' })
    assert.ok(tariffReady(t), p.id)
    assert.equal(t.taxPct, '5')                                          // the person's own tax box is kept
    assert.equal(t.slabs.at(-1).upto, null)
    assert.match(p.source, /order|schedule/i)
  }
})

test('slab bills match worked examples', () => {
  assert.equal(energyCharge(500, presetTariff('upcl')), 365 + 525 + 1430 + 780)       // ₹3,100 for 500 units
  assert.equal(energyCharge(200, presetTariff('up-urban')), 150 * 5.5 + 50 * 6)       // ₹1,125
  assert.ok(Math.abs(energyCharge(250, presetTariff('msedcl')) - (100 * 5.56 + 150 * 12.4)) < 1e-9)
  assert.equal(energyCharge(450, presetTariff('delhi')), 600 + 900 + 325)
})

test('fixed charges follow the sanctioned load', () => {
  assert.equal(presetTariff('upcl', 2).fixed, '170')
  assert.equal(presetTariff('upcl', 1).fixed, '75')
  assert.equal(presetTariff('delhi', 3).fixed, '150')
  assert.equal(presetTariff('msedcl', 5).fixed, '130')
  assert.equal(monthBill(100, presetTariff('up-urban', 1)).total, 550 + 110)
})
