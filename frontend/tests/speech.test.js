// What the "Listen" button says, and which voice it picks. (The speaking itself is checked in the browser tests.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chunks, pickVoice, sentences, speakable, voiceLabel, voicesFor } from '../src/speech.js'

test('symbols become words a voice can say', () => {
  assert.equal(speakable('That’s about 1,040 units (kWh) a day. At your rates, about ₹54,771.'),
    'That’s about 1,040 units a day. At your rates, about 54,771 rupees.')
  assert.equal(speakable('Up to 41 °C on Friday; 12 kWh/yr per m²; 15% off'), 'Up to 41 degrees on Friday; 12 units a year per square metres; 15 percent off')
  assert.equal(speakable('रोज़ लगभग 30 यूनिट (kWh)। लगभग ₹1,450। AC से 41 °C', 'hi'), 'रोज़ लगभग 30 यूनिट। लगभग 1,450 रुपये। ए सी से 41 डिग्री')
  assert.equal(speakable('between 900–1,100 on 01-09-2025'), 'between 900 to 1,100 on 01-09-2025')   // dates keep their hyphens
})

test('one sentence at a time, in English and Hindi', () => {
  assert.deepEqual(sentences('About 900 units. The busiest day is Friday! Add a bill?'), ['About 900 units.', 'The busiest day is Friday!', 'Add a bill?'])
  assert.deepEqual(sentences('रोज़ लगभग 30 यूनिट। सबसे ज़्यादा शुक्रवार को।'), ['रोज़ लगभग 30 यूनिट।', 'सबसे ज़्यादा शुक्रवार को।'])
  assert.deepEqual(sentences('Costs ₹1,450.50 a month.'), ['Costs ₹1,450.50 a month.'])                 // decimals don't split
})

test('Indian pronunciations: geyser, AC, kW (spoken only)', () => {
  assert.equal(speakable('Homes without AC or geyser; 2 ACs and 3 geysers; a 2 kW heater'),
    'Homes without A C or geezer; 2 A Cs and 3 geezers; a 2 kilowatt heater')
  assert.equal(speakable('AC और गीज़र, 2 kW', 'hi'), 'ए सी और गीज़र, 2 किलोवाट')
})

test('paragraphs are spoken whole; long ones split at sentence ends', () => {
  assert.deepEqual(chunks('One. Two. Three.'), ['One. Two. Three.'])
  const long = 'A'.repeat(150) + '. ' + 'B'.repeat(150) + '.'
  assert.deepEqual(chunks(long), ['A'.repeat(150) + '.', 'B'.repeat(150) + '.'])
})

test('voices: only the three Google English voices when there; otherwise all English voices', () => {
  const v = (name, lang, localService = true, d = false) => ({ name, lang, localService, default: d, voiceURI: name })
  const chrome = [v('Microsoft David - English (United States)', 'en-US', true, true), v('Microsoft Heera - English (India)', 'en-IN'),
    v('Google US English', 'en-US', false), v('Google UK English Female', 'en-GB', false), v('Google UK English Male', 'en-GB', false), v('Google हिन्दी', 'hi-IN', false)]
  assert.deepEqual(voicesFor(chrome, 'en').map(x => x.name), ['Google US English', 'Google UK English Female', 'Google UK English Male'])
  assert.equal(pickVoice(chrome, 'en').name, 'Google US English')
  assert.equal(pickVoice(chrome, 'en', 'Google UK English Male').name, 'Google UK English Male')
  assert.equal(pickVoice(chrome, 'en', 'Microsoft David - English (United States)').name, 'Google US English')   // hidden voices can't be chosen
  assert.equal(pickVoice(chrome, 'hi').name, 'Google हिन्दी')
  const phone = [v('English United States', 'en-US', true, true), v('English India', 'en-IN')]           // no Google voices: show them all
  assert.equal(voicesFor(phone, 'en').length, 2)
  assert.equal(pickVoice([v('US', 'en-US')], 'hi'), null)
  assert.equal(voiceLabel(chrome[2]), 'US English (online)')
  assert.equal(voiceLabel(chrome[3]), 'UK English Female (GB, online)')
})
