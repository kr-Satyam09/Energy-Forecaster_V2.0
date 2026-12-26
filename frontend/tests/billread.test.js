// Reading bills from their text. Every sample here is invented (made-up names, numbers and
// companies), written in the styles of common Indian bills, with typical OCR mistakes added.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clean, datesIn, findLabel, numbersIn, readBill } from '../src/billread.js'

const TODAY = '2025-10-20'

test('dates in the formats Indian bills use', () => {
  const iso = l => datesIn(l).filter(d => d.iso).map(d => d.iso)
  assert.deepEqual(iso('Bill Date 03-SEP-2025 Due Date 17.SEP2025'), ['2025-09-03', '2025-09-17'])
  assert.deepEqual(iso('from 01/08/2025 to 31/08/2025'), ['2025-08-01', '2025-08-31'])
  assert.deepEqual(iso('DT:11-08-10 TIME:12:15'), ['2010-08-11'])
  assert.deepEqual(iso('Reading on 5 Sept 2025, next on Sep 4, 2025'), ['2025-09-05', '2025-09-04'])
  assert.deepEqual(iso('बिल दिनांक 05 मार्च 2020'), ['2020-03-05'])
  assert.deepEqual(iso('Due 17.SEF2025'), ['2025-09-17'])                       // OCR: P read as F
  assert.deepEqual(iso('2025-09-03'), ['2025-09-03'])
  assert.deepEqual(iso('31-02-2025 and 1.26 kW'), [])                             // no such day; a load is not a date
  assert.deepEqual(datesIn('Bill Month FEB-2020, PRES 08/2010').map(d => d.month), ['2020-02', '2010-08'])
})

test('numbers, with dates, times and long ids left out', () => {
  assert.deepEqual(numbersIn('Net Billed Unit 176.00 on 01-09-2025 at 12:15, A/c 9731546287').map(n => n.v), [176])
  assert.deepEqual(numbersIn('Amount ₹ 1,08,089.50 and 2,288/-').map(n => n.v), [108089.5, 2288])
  assert.deepEqual(numbersIn(clean('Units 2O5 kWh, Rs.1,450')).map(n => n.v), [205, 1450])
})

test('labels survive OCR spelling mistakes, Hindi must match', () => {
  assert.ok(findLabel('Poyable Amount 2288', 'payable amount') > 0)
  assert.ok(findLabel('Net Biled Unit 176', 'net billed unit') > 0)
  assert.equal(findLabel('Pay online', 'payable amount'), -1)
  assert.ok(findLabel('कुल यूनिट 107', 'कुल यूनिट') > 0)
})

test('a bilingual state-board bill: units, reading dates in the meter table, amount', () => {
  const text = `
  डेमो विद्युत वितरण निगम लिमिटेड / DEMO VIDYUT VITRAN NIGAM LTD
  उपभोक्ता का नाम / Name : ASHA VERMA         खाता संख्या / Account No. 1234567890
  बिल दिनांक / Bill Date 03-SEP-2025          बिल आधार / Bill Basis OK
  देय तिथि / Due Date 17-SEP-2025             देय धनराशि / Payable Amount 2288
  नेट बिल्ड यूनिट / Net Billed Unit 176.00     देय तिथि तक धनराशि / Payable by Due date 2277
  Meter No  Phase  Load  Previous Reading Date  Previous Reading  Status  Current Reading Date  Current Reading  Status  MF  Units
  DMX1234  1  1.26  01-AUG-2025  556  OK  01-SEP-2025  732  OK  1  176
  Mobile 9876543210`
  const r = readBill(text, { today: TODAY })
  assert.deepEqual([r.units.value, r.units.how, r.units.sure], [176, 'both', true])
  assert.equal(r.amount.value, 2288)
  assert.equal(r.billDate, '2025-09-03')
  assert.deepEqual([r.start, r.end, r.period.how], ['2025-08-01', '2025-08-31', 'readings'])   // 31 days, reading to reading
})

test('a spot bill from a hand-held machine: PRES / PREV / UNITS, total amount due', () => {
  const text = `DEMO POWER ELECTRICITY BILL
  BILL NO:002 DT:11-09-25 TIME:12:15
  NAME: R K SHARMA
  CAT: 2 SC: 0 PH: 3
  LOAD: 4.75 MF: 1
  READING MONTH STATUS
  PRES: 15240 09/2025 01
  PREV: 14930 08/2025 01
  UNITS: 310 AVG: 296
  ENERGY CHARGES : 2321.00
  BILL AMOUNT : 2562.55
  NET AMOUNT : 2563.00
  TOTAL AMOUNT DUE: 2918.45
  NOTE : PAYMENT AFTER DUE DATE ATTRACTS SURCHARGE`
  const r = readBill(text, { today: TODAY })
  assert.equal(r.units.value, 310)
  assert.equal(r.units.how, 'both')                                              // 15240 - 14930 = 310
  assert.equal(r.amount.value, 2918.45)
  assert.equal(r.start, null)                                                    // only months, no days: left for the person
})

test('a Hindi bill: units from the reading table, a bill month, history rows ignored', () => {
  const text = `डेमो क्षेत्र विद्युत वितरण कंपनी
  बिल माह Bill Month FEB-2020     बिल दिनांक 05-Mar-2020
  वर्तमान रीडिंग  पिछली रीडिंग  गुणक  खपत
  4677  4570  1.0  107
  कुल देय राशि 223.00
  माह  रीडिंग दिनांक  रीडिंग  खपत
  NOV-2019 24/11/2019 4433 87
  DEC-2019 21/12/2019 4509 76
  JAN-2020 20/01/2020 4570 61`
  const r = readBill(text, { today: TODAY })
  assert.equal(r.units.value, 107)
  assert.equal(r.amount.value, 223)
  assert.equal(r.billDate, '2020-03-05')
  assert.equal(r.period.sure, false)                                              // a guess: the screen asks to check
})

test('a private-utility bill with a stated billing period and OCR noise', () => {
  const text = `Demo Power Delhi Ltd
  Billing Period : 12-Jul-2025 to 11-Aug-2025      No. of days 31
  Sanctioned Load 3 kW     Units Consumed (kWh) : 2O5
  Rate 0-200 units @ 3.00, 201-400 units @ 4.50
  Previous Reading 10234   Current Reading 10439
  Net Amount Payable Rs.1,893.00     Amount after due date Rs.1,950.00`
  const r = readBill(text, { today: TODAY })
  assert.equal(r.units.value, 205)
  assert.equal(r.units.how, 'both')
  assert.deepEqual([r.start, r.end, r.period.how], ['2025-07-12', '2025-08-11', 'stated'])
  assert.equal(r.amount.value, 1893)
})

test('only meter readings: the difference is offered, but not as sure', () => {
  const r = readBill('Present Reading 8840\nPrevious Reading 8612\nReading date 02/10/2025, last 01/09/2025', { today: TODAY })
  assert.equal(r.units.value, 228)
  assert.equal(r.units.sure, false)
  assert.deepEqual([r.start, r.end], ['2025-09-01', '2025-10-01'])
})

test('class notes are not a bill: "Unit 1" is a chapter, not one unit of electricity', () => {
  const notes = `Engineering Physics - Lecture Notes
  UNIT - 1: Quantum Mechanics
  Unit 1 covers the wave function. Energy is measured in joules; 1 kWh = 3.6 MJ.
  Unit II: Semiconductors
  Units and dimensions, page 12
  Reading list: 3 books. Assignment due on 12/09/2025.`
  const r = readBill(notes, { today: TODAY })
  assert.equal(r.units, null)
  assert.equal(r.isBill, false)
  assert.equal(readBill('UNIT-3 Thermodynamics\nunit 4', { today: TODAY }).units, null)
})

test('real bills are recognised as bills', () => {
  const r = readBill(`ELECTRICITY BILL\nAccount No 123\nUnits consumed 245\nAmount payable 1,900`, { today: TODAY })
  assert.equal(r.isBill, true)
  assert.equal(readBill('Spot bill\nPRES: 15240\nPREV: 14930\nUNITS: 310\nTOTAL AMOUNT DUE 2918', { today: TODAY }).isBill, true)
  assert.equal(readBill('Total units 12 kWh', { today: TODAY }).units.value, 12)          // small but marked kWh: kept
})

test('nothing useful: nothing is made up', () => {
  const r = readBill('Thank you for paying on time.\nCall 1912 for complaints.', { today: TODAY })
  assert.deepEqual([r.units, r.start, r.end, r.amount], [null, null, null, null])
})
