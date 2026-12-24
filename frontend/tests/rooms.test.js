// Rooms -> floor area: the maths behind "Count the rooms".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROOMSETS, SET_FOR, roomsArea } from '../src/rooms.js'

test('a 3-room flat with a kitchen and a bathroom', () => {
  // the example from the person who asked for this: 3 rooms, 1 bathroom, 1 kitchen
  const m2 = roomsArea('home', { bed: 2, hall: 1, kitchen: 1, bath: 1 })
  assert.equal(Math.round(m2), Math.round((2 * 11 + 16 + 7 + 4) * 1.15))   // 56 m², about 600 ft²
  assert.ok(m2 > 45 && m2 < 70)
})

test('smaller and larger rooms scale the area', () => {
  const r = { bed: 3, hall: 1, kitchen: 1, bath: 2 }
  assert.ok(roomsArea('home', r, 'small') < roomsArea('home', r) && roomsArea('home', r) < roomsArea('home', r, 'large'))
})

test('the starting rooms of every kind give a sensible building', () => {
  for (const [k, s] of Object.entries(ROOMSETS)) {
    const m2 = roomsArea(k, s.start)
    assert.ok(m2 >= 30 && m2 < 5000, `${k}: ${m2}`)
  }
})

test('every model building type that has rooms maps to a room set', () => {
  for (const [cat, set] of Object.entries(SET_FOR)) assert.ok(ROOMSETS[set], cat)
  assert.equal(SET_FOR['Industrial & storage'], undefined)       // sheds: area only
})

test('no rooms, no area; unknown kinds are safe', () => {
  assert.equal(roomsArea('home', {}), 0)
  assert.equal(roomsArea('nope', { bed: 3 }), 0)
  assert.equal(roomsArea('home', { bed: 'x' }), 0)
})
