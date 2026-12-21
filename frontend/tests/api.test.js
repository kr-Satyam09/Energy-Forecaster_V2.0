// The "server is waking up" handling in api.js, with a fake fetch.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const events = []
globalThis.window = { dispatchEvent: e => events.push(e.detail) }
globalThis.CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o.detail } }
globalThis.document = { cookie: 'csrf=tok' }

const { api, timing, ApiError } = await import('../src/api.js')
Object.assign(timing, { limit: 300, slow: 1000, first: 10, max: 20 })

const json = (status, body) => ({ status, ok: status < 400, headers: new Map([['content-type', 'application/json']]), json: async () => body })
const html = status => ({ status, ok: status < 400, headers: new Map([['content-type', 'text/html']]), json: async () => { throw new Error('not json') } })
let replies, calls
globalThis.fetch = async (path, init) => { calls.push([path, init?.method]); const r = replies.shift(); if (r instanceof Error) throw r; return r ?? html(503) }
beforeEach(() => { events.length = 0; calls = [] })

test('a normal reply goes straight through, with no notice', async () => {
  replies = [json(200, { ok: 1 })]
  assert.deepEqual(await api('/api/x'), { ok: 1 })
  assert.deepEqual(events, [])
})

test('the host page while asleep is retried, and the notice shows then hides', async () => {
  replies = [html(200), html(503), new TypeError('network'), json(200, { ok: 2 })]
  assert.deepEqual(await api('/api/x'), { ok: 2 })
  assert.equal(calls.length, 4)
  assert.deepEqual(events, [true, false])
})

test('gives up after the limit with a plain message', async () => {
  replies = []
  await assert.rejects(api('/api/x'), e => e instanceof ApiError && e.status === 503 && /not answering/.test(e.message))
  assert.deepEqual(events, [true, false])
})

test('our own errors are not retried', async () => {
  replies = [json(200, {}), json(422, { detail: 'Area must be positive' }), json(200, {})] // first: the CSRF cookie call
  await assert.rejects(api('/api/x', { method: 'POST', body: {} }), e => e.status === 422 && e.message === 'Area must be positive')
  assert.equal(calls.filter(c => c[0] === '/api/x').length, 1)
})

test('our own 503 (health says the database is down) is not treated as sleep', async () => {
  replies = [json(503, { detail: 'Weather service is busy' })]
  await assert.rejects(api('/api/x'), e => e.status === 503 && /Weather/.test(e.message))
  assert.equal(calls.length, 1)
})
