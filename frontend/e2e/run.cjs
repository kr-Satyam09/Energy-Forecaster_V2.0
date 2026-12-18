/*
 Browser walk-through of the whole app, plus an accessibility check (axe-core) on each page.
 Start the test server first (python e2e/serve.py), then: npm run e2e
 Fails with a clear message on the first broken step, any page error, or any serious
 accessibility problem. Screenshots go to e2e/screens/.
*/
const fs = require('fs')
const path = require('path')
const assert = require('assert/strict')
const { chromium } = require('playwright')

const BASE = 'http://127.0.0.1:8020'
const SHOTS = path.join(__dirname, 'screens')
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const EMAIL = `e2e-${Date.now()}@example.com`, PW = 'a long test passphrase', PW2 = 'another long passphrase'
fs.mkdirSync(SHOTS, { recursive: true })

const errors = []
function watch(page) {
  page.on('pageerror', e => errors.push(`page error: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/401|status of 4\d\d/.test(m.text())) errors.push(`console: ${m.text()}`) })
}
async function a11y(page, name) {
  await page.waitForTimeout(900)       // let entrance animations finish, so colours are measured at rest
  await page.evaluate(AXE)            // injected over the debugging channel, so the site's CSP stays fully on
  const res = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.help}: ` + v.nodes.slice(0, 4).map(n => `${n.target.join(' ')} [${(n.any[0]?.message || '').slice(0, 90)}]`).join(' | ')))
  assert.deepEqual(res, [], `Accessibility problems on ${name}:\n  ${res.join('\n  ')}`)
}
const step = async (name, fn) => { process.stdout.write(`- ${name} … `); await fn(); console.log('ok') }

;(async () => {
  const browser = await chromium.launch()
  for (const scheme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: scheme })
    const p = await ctx.newPage(); watch(p)
    await p.goto(BASE + '/'); await p.waitForTimeout(800)
    // the site's own typeface must load (a CSS build bug once made every page fall back to Times)
    const font = await p.evaluate(async () => { await document.fonts.ready; return { family: getComputedStyle(document.body).fontFamily, loaded: document.fonts.check('16px "Archivo Variable"') } })
    assert.ok(/Archivo/.test(font.family) && font.loaded, `Archivo font not in use: ${JSON.stringify(font)}`)
    await a11y(p, `landing (${scheme})`)
    await p.goto(BASE + '/login'); await a11y(p, `sign-in (${scheme})`)
    await ctx.close()
  }

  await step('demo: no sign-up, examples, forecast vs actual, nothing kept', async () => {
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
    const d = await dctx.newPage(); watch(d)
    await d.goto(BASE + '/'); await d.click('.hero button:has-text("Try the demo")'); await d.waitForURL(/\/app$/)
    await d.waitForSelector('.demo-banner'); await d.waitForSelector('.demo-card')
    assert.equal(await d.locator('.demo-card').count(), 4); await a11y(d, 'demo home')
    await d.screenshot({ path: path.join(SHOTS, '00-demo-home.png') })
    await d.click('.demo-card:has-text("Check a forecast against the meter")'); await d.waitForURL(/\/app\/history\/\d+$/)
    await d.waitForSelector('.act-form')
    assert.equal(await d.locator('.act-row:not(.head)').count(), 7, 'all 7 past days can be checked')
    const preds = await d.locator('.daylist .dk').allInnerTexts()
    for (let i = 0; i < 3; i++) {
      const v = Number(preds[i].replace(/[^\d.]/g, '')) * (i === 1 ? 1.2 : 0.95)
      await d.locator('.act-row:not(.head) input').nth(i).fill(String(Math.round(v)))
    }
    await d.click('button:has-text("Compare with the forecast")'); await d.waitForSelector('.act-sum')
    assert.equal(await d.locator('.act-pt').count(), 3, 'meter readings drawn on the chart')
    assert.match(await d.locator('.act-sum .kpi.main b').innerText(), /^\d+(\.\d)?%$/)
    await d.locator('.actuals').scrollIntoViewIfNeeded(); await a11y(d, 'forecast vs actual'); await d.screenshot({ path: path.join(SHOTS, '00-forecast-vs-actual.png') })
    await d.click('.side a[href="/app/history"]'); await d.waitForSelector('.hbadge')
    assert.match(await d.locator('.hbadge').first().innerText(), /Checked: [\d.]+% off/)
    await d.click('.demo-banner button:has-text("Leave the demo")'); await d.waitForURL(BASE + '/')
    const me = await d.evaluate(async () => (await fetch('/api/auth/me')).json())
    assert.equal(me, null, 'leaving the demo signs out')
    await dctx.close()
  })

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
  const p = await ctx.newPage(); watch(p)
  const shot = n => p.screenshot({ path: path.join(SHOTS, `${n}.png`) })

  await step('protected pages send you to sign in', async () => {
    await p.goto(BASE + '/app/history'); await p.waitForURL(/\/login\?next=/)
  })
  await step('register; Watt reacts', async () => {
    await p.click('text=Create account')
    await p.fill('#email', EMAIL); assert.ok(await p.locator('.watt-happy').count(), 'Watt should be happy with a valid email')
    await p.focus('#password'); assert.ok(await p.locator('.watt-cover').count(), 'Watt should cover his eyes')
    await p.fill('#password', 'short'); await p.click('button:has-text("Create account")')
    assert.ok(await p.locator('.watt-sad').count(), 'Watt should be sad after an error'); await shot('01-register-error')
    await p.fill('#password', PW); await p.click('button:has-text("Create account")')
    await p.waitForURL(/\/app\/history$/)         // returns to the page you first asked for
    await p.click('.side nav a[href="/app"]'); await p.waitForSelector('.hello')
  })
  await step('home page accessibility', async () => { await a11y(p, 'home') })
  await step('forecast with a bill, hourly curve and bill estimate', async () => {
    await p.click('.side a[href="/app/forecast"]')
    await p.click('.cat:has-text("Office")'); await p.fill('#area', '2500'); await p.click('text=Continue')
    await p.fill('#place', 'Dehra'); await p.click('.place-list button >> nth=0'); await p.click('text=Continue'); await p.click('text=Continue')
    await p.click('text=Add my bill'); await p.fill('#kwh', '31000'); await p.click('text=Run forecast')
    await p.waitForSelector('.result', { timeout: 15000 })
    assert.match(await p.locator('.badge').first().innerText(), /bill/i)
    await p.click('.day >> nth=1'); await p.waitForSelector('.hourly')
    await p.click('.bill-head'); await p.fill('.tariff input >> nth=0', '8')
    assert.match(await p.locator('.bill-big b').innerText(), /^₹[\d,]+$/)
    await a11y(p, 'forecast result'); await shot('02-forecast')
  })
  await step('area in square feet is sent as square metres', async () => {
    await p.click('.side a[href="/app/plan"]'); await p.click('.cat:has-text("Education")')
    await p.click('.unit-switch button:has-text("ft²")'); await p.fill('#parea', '10764')
    assert.match(await p.locator('.field:has(#parea) small').innerText(), /1,000 m²/)
    await p.fill('#place', 'Dehra'); await p.click('.place-list button >> nth=0'); await p.click('text=Estimate the year')
    await p.waitForSelector('.result', { timeout: 15000 })
    assert.match(await p.locator('.res-head p').first().innerText(), /1,000 m²/)
    assert.equal(await p.locator('.combo .mb-bar').count(), 12)                 // units as bars
    assert.equal(await p.locator('.combo .mline.bill').count(), 1)              // bill line (rates were entered on the forecast)
    await p.locator('.combo').scrollIntoViewIfNeeded(); await a11y(p, 'plan result'); await shot('03-plan-month-chart')
    await p.click('.unit-switch button:has-text("m²")').catch(() => {})
  })
  await step('appliance planner: choose by size and stars, no watts', async () => {
    await p.click('.side a[href="/app/appliances"]'); await p.waitForSelector('.appl')
    assert.equal(await p.locator('.appl label:has-text("Watts each (on the box)")').count(), 1)   // only lights take watts
    await p.click('text=+ Add an appliance'); await p.click('.chip:has-text("Air conditioner")')
    const ac = p.locator('.appl').last()
    assert.equal(await ac.locator('label:has-text("Watts")').count(), 0, 'an AC must not ask for watts')
    await ac.locator('label:has-text("Star rating") select').selectOption('3')
    assert.match(await ac.locator('.appl-hint').innerText(), /5 star model would use about [\d,]+ fewer units/)
    await p.click('.chip:has-text("Refrigerator")'); await p.click('.chip:has-text("Geyser")')
    await p.click('text=See the full estimate'); await p.waitForSelector('.result')
    assert.ok(await p.locator('.hbar').count() >= 4)
    assert.equal(await p.locator('.stars-item').count(), 3)                    // AC, fridge and geyser
    assert.match(await p.locator('.stars-item').first().locator('.stars-say').innerText(), /fewer units a year, about ₹[\d,]+ less/)
    assert.equal(await p.locator('.combo .mline.bill').count(), 1)
    await a11y(p, 'appliance result'); await shot('04-appliances')
    await p.locator('.stars-card').scrollIntoViewIfNeeded(); await shot('05-star-savings')
  })
  await step('history lists all three kinds', async () => {
    await p.click('.side a[href="/app/history"]'); await p.waitForSelector('.hrow')
    assert.equal(await p.locator('.hrow').count(), 3); await a11y(p, 'history')
  })
  await step('profile avatar and settings', async () => {
    await p.click('.side nav a[href="/app/profile"]'); await p.click('.avpick >> nth=3'); await p.click('text=Save profile'); await p.waitForSelector('.toast')
    await p.click('.side a[href="/app/settings"]'); await a11y(p, 'settings'); await shot('06-settings')
  })
  await step('change password, then sign in with the new one', async () => {
    await p.fill('#cur', PW); await p.fill('#npw', PW2); await p.click('button:has-text("Change password")'); await p.waitForSelector('.toast')
    await p.click('.side-foot button:has-text("Sign out")'); await p.waitForURL(BASE + '/')
    await p.goto(BASE + '/login'); await p.fill('#email', EMAIL); await p.fill('#password', PW)
    await p.click('button:has-text("Sign in")'); await p.waitForSelector('.watt-sad'); await shot('07-wrong-password')
    await p.fill('#password', PW2); await p.click('button:has-text("Sign in")'); await p.waitForURL(/\/app$/)
  })
  await step('forgot password shows the free recovery options (no email link)', async () => {
    await p.click('.side-foot button:has-text("Sign out")'); await p.waitForURL(BASE + '/')
    await p.goto(BASE + '/login'); await p.click('summary:has-text("Forgot password?")')
    assert.match(await p.locator('.forgot p').innerText(), /ask the site admin/)
    await a11y(p, 'forgot password hint')
    const r = await p.request.get(BASE + '/forgot-password'); assert.equal(r.status(), 200)   // SPA route now shows the 404 page
    await p.goto(BASE + '/forgot-password'); await p.waitForSelector('text=/not found|doesn.t exist|no page/i')
    await p.goto(BASE + '/login'); await p.fill('#email', EMAIL); await p.fill('#password', PW2); await p.click('button:has-text("Sign in")'); await p.waitForURL(/\/app$/)
  })
  await step('phone layout has no sideways scrolling', async () => {
    const m = await browser.newContext({ viewport: { width: 375, height: 812 }, storageState: await ctx.storageState() })
    const q = await m.newPage(); watch(q)
    for (const route of ['/', '/app', '/app/forecast', '/app/appliances', '/app/settings']) {
      await q.goto(BASE + route); await q.waitForTimeout(500)
      assert.ok(await q.evaluate(() => document.documentElement.scrollWidth) <= 375, `page ${route} scrolls sideways on a phone`)
    }
    await m.close()
  })
  await browser.close()
  assert.deepEqual(errors, [], `Errors in the browser:\n  ${errors.join('\n  ')}`)
  console.log('\nAll browser checks passed.')
})().catch(e => { console.error('\nFAILED:', e.message); process.exit(1) })
