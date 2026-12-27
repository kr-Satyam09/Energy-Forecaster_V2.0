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
const { fakeBill } = require('./fake-bill.cjs')
const SPEECH_STUB = require('./speech-stub.cjs')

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
    assert.equal(await p.locator('.hero3-card').count(), 0)                            // no chart card in the hero, by request
    if (scheme === 'dark') {                                                            // the cue scrolls down to what it does
      await p.click('.hero3-next'); await p.waitForTimeout(1200)
      const top = await p.locator('#features').evaluate(e => e.getBoundingClientRect().top)
      assert.ok(Math.abs(top) < 40, `"See what it does" should land on the features, got top=${top}`)
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300)
    }
    // every rule in the stylesheet must apply (an unclosed brace once swallowed the whole landing page's CSS)
    assert.equal(await p.locator('.tile3').first().evaluate(e => getComputedStyle(e).borderRadius), '20px', 'landing CSS not applied')
    assert.match(await p.locator('.hero3-title').innerText(), /Know tomorrow’s electricity, today/)
    assert.match(await p.locator('.side-logo').first().innerText(), /Lumora/)
    await p.locator('.stats3').scrollIntoViewIfNeeded(); await p.waitForTimeout(1700)
    assert.match(await p.locator('.stat3 b').first().innerText(), /^1,489$/)       // the numbers count up to the real figures
    await p.locator('.bento3').scrollIntoViewIfNeeded(); await p.waitForTimeout(1200)
    assert.equal(await p.locator('.tile3').count(), 7)
    for (const sel of ['.who', '.acc', '.faq']) { await p.locator(sel).scrollIntoViewIfNeeded(); await p.waitForTimeout(900) }
    await a11y(p, `landing (${scheme})`)
    if (scheme === 'dark') {
      await p.click('.who-tab:has-text("My home")'); assert.equal(await p.locator('.pv-scale').count(), 1)
      await p.keyboard.press('ArrowLeft'); assert.equal(await p.locator('.who-tab[aria-selected=true]').innerText(), 'Planning a building')
      await p.screenshot({ path: path.join(SHOTS, '12-landing.png'), fullPage: true })
    }
    await p.goto(BASE + '/login'); await a11y(p, `sign-in (${scheme})`)
    await ctx.close()
  }

  await step('"How the model was built": the analysis, public, with charts', async () => {
    const mp = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(mp)
    await mp.goto(BASE + '/how-it-was-built'); await mp.waitForSelector('.ms-sec')
    assert.equal(await mp.locator('.ms-sec').count(), 10)
    assert.ok(await mp.locator('.viz svg').count() >= 12, 'charts drawn')
    assert.match(await mp.locator('.ms-stats').innerText(), /% → [\d.]+%/)
    await mp.click('.ms-sec .chip:has-text("Boys hostel")')
    assert.match(await mp.locator('svg[aria-label*="Boys hostel"]').first().getAttribute('aria-label'), /Boys hostel/)
    await mp.locator('.viz-table summary').first().click()
    assert.ok(await mp.locator('.viz-table[open] tbody tr').count() >= 6)
    await a11y(mp, 'how the model was built')
    await mp.screenshot({ path: path.join(SHOTS, '24-model-page.png'), fullPage: true })
    await mp.close()
  })
  await step('demo: no sign-up, examples, forecast vs actual, nothing kept', async () => {
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
    const d = await dctx.newPage(); watch(d)
    await d.goto(BASE + '/'); await d.click('.hero3 button:has-text("Try the demo")')
    await d.waitForSelector('.tour[role=dialog]'); await a11y(d, 'guided tour')                 // first visit: the one-minute guide
    await d.screenshot({ path: path.join(SHOTS, '00-tour.png') })
    for (let i = 0; i < 3; i++) await d.click('.tour button:has-text("Next")')
    await d.screenshot({ path: path.join(SHOTS, '00-tour-last.png') })
    await d.click('.tour button:has-text("Start the demo")'); await d.waitForURL(/\/app$/)
    await d.waitForSelector('.demo-banner'); await d.waitForSelector('.demo-card')
    assert.equal(await d.locator('.demo-card').count(), 4)
    await d.waitForTimeout(1200); await a11y(d, 'demo home')     // after the one-time welcome has played
    await d.screenshot({ path: path.join(SHOTS, '00-demo-home.png') })
    await d.click('.demo-card:has-text("Check a forecast against the meter")'); await d.waitForURL(/\/app\/history\/\d+$/)
    await d.waitForSelector('.act-form')
    assert.equal(await d.locator('.act-row:not(.head)').count(), 7, 'all 7 past days can be checked')
    const preds = await d.locator('.daylist .dk').allInnerTexts()
    for (let i = 0; i < 3; i++) {
      const v = Number(preds[i].replace(/[^\d.]/g, '')) * (i === 1 ? 1.2 : i === 2 ? 1.7 : 0.95)      // day 3: far too high
      await d.locator('.act-row:not(.head) input').nth(i).fill(String(Math.round(v)))
    }
    await d.click('button:has-text("Compare with the forecast")'); await d.waitForSelector('.act-sum')
    assert.equal(await d.locator('.act-pt').count(), 3, 'meter readings drawn on the chart')
    assert.match(await d.locator('.act-sum .kpi.main b').innerText(), /^\d+(\.\d)?%$/)
    assert.match(await d.locator('.notice.unusual').first().innerText(), /Unusual day: .*Did something stay on/s)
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

  await step('read a bill from a photo and a PDF (in the browser), then listen to the result', async () => {
    // an invented bill, as a phone-sized picture and as a PDF with real text
    const bill = fakeBill()
    const mk = await browser.newPage({ viewport: { width: 960, height: 900 }, deviceScaleFactor: 2 })
    await mk.setContent(bill.html)
    const png = await mk.screenshot({ fullPage: true }), pdf = await mk.pdf({ format: 'A4' })
    await mk.close()
    const bctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await bctx.addInitScript(SPEECH_STUB)                   // headless browsers have no voices: record what would be said
    const b = await bctx.newPage(); watch(b)
    await b.goto(BASE + '/'); await b.click('.hero3 button:has-text("Try the demo")')
    await b.waitForSelector('.tour[role=dialog]')
    for (let i = 0; i < 3; i++) await b.click('.tour button:has-text("Next")')
    await b.click('.tour button:has-text("Start the demo")')
    await b.waitForURL(/\/app$/); await b.goto(BASE + '/app/bill'); await b.waitForSelector('.reader.idle')
    // a page of class notes is not a bill: nothing is offered to fill in
    const nb = await browser.newPage()
    await nb.setContent('<h1>Engineering Physics notes</h1><p>UNIT - 1: Quantum Mechanics</p><p>Unit 1 covers the wave function. 1 kWh = 3.6 MJ.</p><p>Unit II: Semiconductors. Reading list due 12/09/2025.</p>')
    const notes = await nb.pdf({ format: 'A4' }); await nb.close()
    await b.setInputFiles('[data-testid=bill-file]', { name: 'notes.pdf', mimeType: 'application/pdf', buffer: notes })
    await b.waitForSelector('.reader.notbill', { timeout: 30000 })
    assert.equal(await b.locator('.reader button:has-text("Use these")').count(), 0)
    await b.click('.reader button:has-text("type them")')
    // units that can't be right get a gentle warning as you type
    await b.fill('#units', '1'); assert.match(await b.locator('.field-warn').innerText(), /fridge/)
    await b.fill('#units', '150'); assert.equal(await b.locator('.field-warn').count(), 0)
    await b.fill('#units', '')
    // a wrong kind of file is refused with a plain message
    await b.setInputFiles('[data-testid=bill-file]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
    assert.match(await b.locator('.reader .err').innerText(), /photo \(JPG or PNG\) or a PDF/)
    // the photo: OCR runs in this page, with the site's own security policy on
    await b.setInputFiles('[data-testid=bill-file]', { name: 'bill.png', mimeType: 'image/png', buffer: png })
    await b.waitForSelector('.reader.working')
    await b.waitForSelector('.reader.done', { timeout: 90000 })
    const found = await b.locator('.reader-found dl').innerText()
    assert.match(found, /176/); assert.match(found, /₹1,450/); assert.match(found, /Matches the meter readings/)
    await b.locator('.reader.done').scrollIntoViewIfNeeded(); await a11y(b, 'bill read from a photo')
    await b.locator('.step-card').nth(1).screenshot({ path: path.join(SHOTS, '20-bill-photo-read.png') })
    await b.click('.reader button:has-text("Use these")')
    assert.deepEqual([await b.inputValue('#units'), await b.inputValue('#bfrom'), await b.inputValue('#bto'), await b.inputValue('#amount')],
      [bill.units, bill.start, bill.end, bill.amount])
    assert.equal(await b.locator('input.from-bill').count(), 4, 'filled fields are marked for checking')
    await b.fill('#units', '177'); assert.equal(await b.locator('input.from-bill').count(), 3, 'editing a field clears its mark')
    // the PDF: its own text, no OCR needed
    await b.click('.reader button:has-text("Read another bill")').catch(() => {})
    await b.setInputFiles('[data-testid=bill-file]', { name: 'bill.pdf', mimeType: 'application/pdf', buffer: pdf })
    await b.waitForSelector('.reader.done', { timeout: 30000 })
    assert.match(await b.locator('.reader-found dl').innerText(), /176[\s\S]*Matches the meter readings/)
    await b.click('.reader button:has-text("Use these")')
    assert.equal(await b.inputValue('#units'), '176')
    // check the bill, then Listen: Watt reads the summary, symbols in words, slower when asked
    await b.click('button:has-text("Check my bill")'); await b.waitForSelector('.story .listen')
    await b.click('.listen button:has-text("Listen")'); await b.waitForSelector('.story-text .reading')
    await b.waitForFunction(() => window.__said.length >= 3)          // the title (with Watt's opening), then the lines
    const said = await b.evaluate(() => window.__said)
    assert.ok(said[0].text.startsWith('I’ve looked at your bill.') && said[0].text.endsWith((await b.locator('.story h2').innerText()).trim()), said[0].text)
    assert.ok(said.every(x => x.lang === 'en-US' && x.rate === 1 && x.voice === 'Google US English' && !/kWh|₹|geyser/i.test(x.text)), JSON.stringify(said))
    assert.ok(said.some(x => /homes without A C or geezer/.test(x.text)), 'said the Indian way: "geezer", "A C"')
    await b.click('.listen button:has-text("Pause")'); await b.click('.listen button:has-text("Resume")')
    await b.click('.listen button:has-text("Faster")'); await b.waitForFunction(() => window.__said.at(-1).rate === 1.2)
    await b.click('.listen-speed button:has-text("Normal")'); await b.waitForFunction(() => window.__said.at(-1).rate === 1)
    assert.equal(await b.locator('.listen-voice option').count(), 3)                 // only the three Google English voices
    await b.selectOption('.listen-voice select', 'Google UK English Female'); await b.waitForFunction(() => window.__said.at(-1).voice === 'Google UK English Female')
    assert.match(await b.locator('.listen-voice option:checked').innerText(), /UK English Female \(GB, online\)/)
    await b.click('.listen button:has-text("Stop")'); assert.equal(await b.locator('.story-text .reading').count(), 0)
    await a11y(b, 'listen controls')
    // in Hindi it speaks Hindi; with no Hindi voice it says how to add one
    await b.click('.side-prefs button:has(.lang-ic)'); await b.waitForSelector('html[lang=hi]')
    await b.click('.listen button:has-text("सुनें")'); await b.waitForFunction(() => window.__said.at(-1).lang === 'hi-IN')
    assert.match(await b.evaluate(() => window.__said.at(-1).text), /[\u0900-\u097F]/)
    await b.click('.listen button:has-text("बंद करें")')
    await b.evaluate(() => { const v = window.speechSynthesis.getVoices().filter(x => x.lang.startsWith('en')); window.speechSynthesis.getVoices = () => v })
    await b.click('.listen button:has-text("सुनें")'); await b.waitForSelector('.listen-note')
    await b.click('.side-prefs button:has(.lang-ic)'); await b.waitForSelector('html[lang=en]')
    await bctx.close()
  })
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
    assert.equal(await p.locator('.page.welcome .hello-watt').count(), 1, 'first visit after sign-in plays the welcome')
    await p.waitForTimeout(1600); await shot('01-welcome')
  })
  await step('home: four tasks and "not sure which one?"', async () => {
    assert.equal(await p.locator('.task').count(), 4)
    assert.equal(await p.locator('.task .task-pic > *').count(), 4)                // each task shows a small moving picture
    await p.click('.chooser summary'); await p.click('.chip:has-text("Yes, it’s in use")'); await p.click('.chip:has-text("Whether my bill is normal")')
    assert.equal(await p.locator('.ch-pick').getAttribute('href'), '/app/bill')
    await a11y(p, 'home'); await shot('01-home-tasks')
  })
  await step('forecast with a bill, hourly curve and bill estimate', async () => {
    await p.click('.side a[href="/app/forecast"]')
    await p.click('.cat:has-text("Office")')
    // offices start with the area (people planning offices think in area); rooms are one tap away
    assert.equal(await p.locator('.size-mode button[aria-pressed=true]').innerText(), 'I know the area')
    await p.click('.size-mode button:has-text("Count the rooms")')
    await p.fill('#room-area-desk', '40'); await p.click('button[aria-label="More: Meeting room"]')
    assert.match(await p.locator('.room-total').innerText(), /Floor area about [\d,]+ m²/)
    assert.match(await p.locator('.faside-rows').innerText(), /Office, [\d,]+ m²/)
    await a11y(p, 'size by rooms'); await shot('16-rooms')
    await p.click('.size-mode button:has-text("I know the area")'); await p.fill('#area', '2500'); await p.click('text=Continue')
    await p.fill('#place', 'Dehra'); await p.click('.place-list button >> nth=0'); await p.click('text=Continue'); await p.click('text=Continue')
    await p.click('.choice:has-text("I have last month’s bill")'); await p.fill('#kwh', '31000')
    assert.equal(await p.locator('.reader.idle').count(), 1, 'the forecast form can read a bill too')
    assert.match(await p.locator('.review').innerText(), /an office building of 2,500 m² in Dehradun, 7 days .* using your bill/)
    await p.click('text=Show my forecast')
    await p.waitForSelector('.result', { timeout: 15000 })
    assert.match(await p.locator('.story h2').innerText(), /^About [\d,]+ units over the next 7 days$/)
    assert.match(await p.locator('.badge').first().innerText(), /bill/i)
    await p.click('.day >> nth=1'); await p.waitForSelector('.hourly')
    await p.click('.bill-head'); await p.fill('.tariff input >> nth=0', '8')
    assert.match(await p.locator('.bill-big b').innerText(), /^₹[\d,]+$/)
    const rs = async () => Number((await p.locator('.bill-big b').innerText()).replace(/[₹,]/g, ''))
    await p.waitForTimeout(1200); const at8 = await rs()
    await p.fill('.tariff input >> nth=0', '16'); await p.waitForTimeout(1200)      // the bill rolls to the new figure
    assert.ok(Math.abs(await rs() - 2 * at8) <= 2, `twice the rate should double the bill: ${at8} -> ${await rs()}`)
    await p.fill('.tariff input >> nth=0', '8'); await p.waitForTimeout(1200)
    await a11y(p, 'forecast result'); await shot('02-forecast')
  })
  await step('show in rupees, and a clean printable page', async () => {
    await p.locator('.res-tools').scrollIntoViewIfNeeded()
    await p.click('.show-switch button:has-text("₹")')
    assert.match(await p.locator('.kpi.main b').innerText(), /^₹[\d,]+$/)
    assert.equal(await p.locator('.res-tools button:has-text("Print or save as PDF")').count(), 1)
    await p.waitForTimeout(1500)                     // let the numbers finish counting
    await p.emulateMedia({ media: 'print' })
    assert.equal(await p.locator('.side').isVisible(), false, 'menu hidden on paper')
    assert.equal(await p.locator('.print-head').isVisible(), true, 'title and date shown on paper')
    assert.equal(await p.locator('.feedback').isVisible(), false)
    // charts further down wait to animate until scrolled to; on paper nothing may wait, or they print blank
    assert.deepEqual(await p.locator('.chart path, .chart rect').evaluateAll(es => [...new Set(es.map(e => getComputedStyle(e).animationName))]), ['none'])
    await p.pdf({ path: path.join(SHOTS, '13-forecast-print.pdf'), format: 'A4' })
    await p.emulateMedia({ media: 'screen' })
    assert.equal(await p.locator('.print-head').isVisible(), false)
    await p.click('.show-switch button:has-text("Units")')
    assert.match(await p.locator('.kpi.main b').innerText(), /kWh/)
  })
  await step('carbon, CSV download, and rates from your electricity company', async () => {
    assert.match(await p.locator('.carbon').innerText(), /About [\d,.]+ (kg|tonnes) of CO₂ from the grid over these 7 days/)
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.res-tools button:has-text("Download CSV")')])
    assert.match(dl.suggestedFilename(), /forecast\.csv$/)
    const csv = require('fs').readFileSync(await dl.path(), 'utf8').replace(/^\ufeff/, '').split(/\r?\n/)
    assert.equal(csv[0], 'date,kwh,low,high,temp_min_c,temp_max_c,meter_kwh'); assert.equal(csv.filter(Boolean).length, 8)
    await p.locator('.bill-head').scrollIntoViewIfNeeded()
    if (!(await p.locator('#tariff-preset').count())) await p.click('.bill-head')
    await p.selectOption('#tariff-preset', 'upcl'); await p.fill('#tariff-kw', '2')
    assert.match(await p.locator('.preset').innerText(), /UERC tariff order for UPCL, 30 March 2026/)
    await p.click('button:has-text("Fill in these rates")')
    assert.deepEqual(await p.locator('.slab input[aria-label="Rate in rupees per unit"]').evaluateAll(es => es.map(e => e.value)), ['3.65', '5.25', '7.15', '7.8'])
    assert.equal(await p.locator('.tariff label:has-text("Fixed charge per month") input').inputValue(), '170')   // ₹85 x 2 kW
    await a11y(p, 'tariff presets')
    // back to one rate of ₹8 and no fixed charge for the steps after this one
    await p.click('.tariff button:has-text("One rate per unit")'); await p.fill('.tariff input[placeholder="For example 7.5"]', '8'); await p.fill('.tariff label:has-text("Fixed charge per month") input', '')
  })
  await step('a college: how full it will be changes the forecast', async () => {
    await p.click('.side a[href="/app/forecast"]'); await p.click('.cat:has-text("Education")')
    await p.fill('#area', '5000'); await p.click('text=Continue')
    await p.fill('#place', 'Dehra'); await p.click('.place-list button >> nth=0'); await p.click('text=Continue')
    await p.click('fieldset.students .chip:has-text("Semester break")')
    const pct = Number((await p.locator('#students').inputValue()))
    assert.ok(pct > 30 && pct < 90, `semester-break preset from the campus data: ${pct}%`)
    await a11y(p, 'students present'); await p.click('text=Continue')
    await p.click('.choice:has-text("I have last month’s bill")'); await p.fill('#kwh', '40000')
    assert.equal(await p.locator('fieldset.students').count(), 1, 'and how full it was during the bill')
    await p.click('text=Show my forecast'); await p.waitForSelector('.result', { timeout: 15000 })
    assert.match(await p.locator('.story').innerText(), new RegExp(`Adjusted for ${pct}% of the usual students: about \\d+% less than with 100% present`))
    await shot('21-college-students')
  })
  await step('a home: 3 rooms, a kitchen and a bathroom, with a geyser', async () => {
    await p.click('.side a[href="/app/history"]'); await p.click('.side a[href="/app/forecast"]')
    await p.click('.cat:has-text("Home")')
    await p.click('button[aria-label="More: Bedroom"]')                       // 3 bedrooms + hall, kitchen, bathroom
    assert.match(await p.locator('.room-total').innerText(), /Floor area about 69 m²/)
    assert.equal(await p.locator('#has-geyser').inputValue(), '1')
    await p.click('button[aria-label="More: Ceiling fans"]'); await p.click('button[aria-label="More: Immersion rods"]')   // fans and rods count too
    await p.click('text=Continue')
    await p.fill('#place', 'Dehra'); await p.click('.place-list button >> nth=0'); await p.click('text=Continue'); await p.click('text=Continue')
    assert.match(await p.locator('.review').innerText(), /a home of 69 m² in Dehradun/)
    await p.click('text=Show my forecast'); await p.waitForSelector('.result', { timeout: 15000 })
    assert.match(await p.locator('.res-head').innerText(), /Home/)
    await p.waitForTimeout(1600)                                          // numbers count up
    const perDay = Number((await p.locator('.kpi').nth(1).innerText()).match(/[\d,.]+/)[0].replace(/,/g, ''))
    assert.ok(perDay > 1 && perDay < 30, `a home uses a few units a day, got ${perDay}`)
    assert.match(await p.locator('.appl-check h3').innerText(), /Your appliances add up to [\d,.]+ units a month/)
    assert.match(await p.locator('.ac-list').innerText(), /Ceiling fan × 4/)
    await p.click('.day >> nth=1'); await p.waitForSelector('.hourly')
    assert.match(await p.locator('.hourly').innerText(), /real Indian homes/)
    await a11y(p, 'home forecast'); await shot('18-home-forecast')
  })
  await step('area in square feet is sent as square metres', async () => {
    await p.click('.side a[href="/app/plan"]'); await p.click('.cat:has-text("Education")')
    await p.click('.unit-switch button:has-text("ft²")'); await p.fill('#parea', '10764')
    assert.match(await p.locator('.field:has(#parea) small').innerText(), /1,000 m²/)
    await p.fill('#place', 'Dehra'); await p.click('.place-list button >> nth=0'); await p.click('text=Show the yearly estimate')
    await p.waitForSelector('.result', { timeout: 15000 })
    assert.match(await p.locator('.res-head p').first().innerText(), /1,000 m²/)
    assert.equal(await p.locator('.combo .mb-bar').count(), 12)                 // units as bars
    assert.equal(await p.locator('.combo .mline.bill').count(), 1)              // bill line (rates were entered on the forecast)
    await p.locator('.combo').scrollIntoViewIfNeeded(); await a11y(p, 'plan result'); await shot('03-plan-month-chart')
    await p.click('.unit-switch button:has-text("m²")').catch(() => {})
  })
  await step('appliance planner: start from my home’s rooms', async () => {
    await p.click('.side a[href="/app/appliances"]'); await p.waitForSelector('.appl')
    await p.click('.room-start summary'); await p.click('button[aria-label="More: Bedroom"]'); await p.click('button[aria-label="More: Air conditioners"]')
    await p.click('text=Make my appliance list')
    const names = await p.locator('.appl').allInnerTexts()
    assert.ok(names.some(n => /Air conditioner/.test(n)) && names.some(n => /Ceiling fan/.test(n)) && names.some(n => /Geyser/.test(n)), 'list made from rooms')
    assert.ok(Number(await p.locator('#aarea').inputValue()) > 50, 'area filled from the rooms')
    await shot('17-appliances-from-rooms')
  })
  await step('appliance planner: choose by size and stars, no watts', async () => {
    await p.click('.side a[href="/app/history"]'); await p.click('.side a[href="/app/appliances"]'); await p.waitForSelector('.appl')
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
  await step('bill check: a home with AC, against the appliance list', async () => {
    await p.click('.side a[href="/app/bill"]'); await p.waitForSelector('.choice2')
    await p.click('.check:has-text("air conditioner")'); await p.fill('#units', '320'); await p.click('.chip:has-text("Last month")')
    await p.selectOption('.field:has-text("My appliance list") select', { index: 1 })
    await a11y(p, 'bill check form'); await shot('08-bill-form')
    await p.click('button:has-text("Check my bill")'); await p.waitForSelector('.gauge')
    assert.match(await p.locator('.story h2').innerText(), /Your bill (looks normal|is (a bit )?high|is lower)/)
    assert.ok(await p.locator('.plan-vs .pv-row').count() === 2 && await p.locator('.reasons li').count() >= 1)
    await a11y(p, 'bill check result'); await shot('09-bill-result')
  })
  await step('history lists all four kinds (and the home forecast)', async () => {
    await p.click('.side a[href="/app/history"]'); await p.waitForSelector('.hrow')
    assert.equal(await p.locator('.hrow').count(), 6); await a11y(p, 'history')
    // every row carries a mini chart of its result: lines for forecasts, bars for years, a marker for the bill
    assert.equal(await p.locator('.hrow .hspark').count(), 6)
    assert.equal(await p.locator('.hrow .hspark.bars').count(), 2)
    assert.equal(await p.locator('.hrow .hspark.pos').count(), 1)
    await p.waitForTimeout(1500)
    const dash = await p.locator('.hrow .hs-line').first().evaluate(e => getComputedStyle(e).strokeDashoffset)
    assert.ok(/^0(px)?$/.test(dash), `sparkline should have drawn in, dashoffset=${dash}`)
    await shot('19-history-sparks')
  })
  await step('compare two results side by side', async () => {
    await p.click('.compare-bar button:has-text("Compare two")')
    await p.locator('.hpick input').nth(0).check(); await p.locator('.hpick input').nth(1).check()
    await p.click('button:has-text("Compare these two")'); await p.waitForURL(/\/app\/compare\?a=\d+&b=\d+/)
    await p.waitForSelector('.cmp-say')
    assert.equal(await p.locator('.cmp-card').count(), 2)
    assert.match(await p.locator('.cmp-say').innerText(), /B uses [\d.]+% (less|more) than A each day|about the same/)
    await a11y(p, 'compare'); await shot('22-compare')
  })
  await step('split a bill between flatmates, on the device', async () => {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
    await p.click('.side a[href="/app/split"]'); await p.waitForSelector('#split-amount')
    await p.fill('#split-amount', '3000'); await p.fill('#split-units', '300')
    await p.click('.choice:has-text("By use")')
    await p.locator('.split-person input[type=number]').nth(1).fill('6')          // person 1: AC six hours a day
    await p.locator('.split-person input').nth(0).fill('Asha')
    const pays = (await p.locator('.split-table tbody td b').allInnerTexts()).map(x => Number(x.replace(/[₹,]/g, '')))
    assert.equal(pays.reduce((a, b) => a + b, 0), 3000); assert.ok(pays[0] > 2 * pays[1], `the AC user pays more: ${pays}`)
    await p.click('button:has-text("Copy for WhatsApp")'); await p.waitForSelector('button:has-text("Copied")')
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /^Electricity bill ₹3,000, 300 units, 30 days, split by use[\s\S]*• Asha: ₹/)
    await a11y(p, 'split a bill'); await shot('23-split')
  })
  await step('short screen: sign out is visible without scrolling', async () => {
    await p.setViewportSize({ width: 1280, height: 600 })
    const box = await p.locator('.side-out').boundingBox()
    assert.ok(box && box.y + box.height <= 600, `sign-out button off screen: ${JSON.stringify(box)}`)
    await p.setViewportSize({ width: 1280, height: 860 })
  })
  await step('profile avatar and settings', async () => {
    await p.click('.side-user'); await p.click('.avpick >> nth=3'); await p.click('text=Save profile'); await p.waitForSelector('.toast')
    await p.click('.side a[href="/app/settings"]'); await a11y(p, 'settings'); await shot('06-settings')
  })
  await step('हिंदी: menus, home and questions switch, then back to English', async () => {
    await p.click('.side-prefs button:has(.lang-ic)'); await p.waitForSelector('html[lang=hi]')
    assert.equal(await p.locator('.side nav a[href="/app"]').innerText(), 'होम')
    await p.click('.side nav a[href="/app"]'); await p.waitForSelector('.hello')
    assert.match(await p.locator('.tasks-wrap h2').innerText(), /आप क्या करना चाहेंगे/)
    await a11y(p, 'home in Hindi'); await shot('14-home-hindi')
    await p.click('.side a[href="/app/forecast"]'); assert.match(await p.locator('.step-card h2').first().innerText(), /इमारत/)
    await shot('15-forecast-hindi')
    await p.click('.side-prefs button:has(.lang-ic)'); await p.waitForSelector('html[lang=en]')
    await p.click('.side a[href="/app/settings"]')
  })
  await step('change password, then sign in with the new one', async () => {
    await p.fill('#cur', PW); await p.fill('#npw', PW2); await p.click('button:has-text("Change password")'); await p.waitForSelector('.toast')
    await p.click('.side-out'); await p.waitForURL(BASE + '/')
    await p.goto(BASE + '/login'); await p.fill('#email', EMAIL); await p.fill('#password', PW)
    await p.click('button:has-text("Sign in")'); await p.waitForSelector('.watt-sad'); await shot('07-wrong-password')
    await p.fill('#password', PW2); await p.click('button:has-text("Sign in")'); await p.waitForURL(/\/app$/)
  })
  await step('forgot password shows the free recovery options (no email link)', async () => {
    await p.click('.side-out'); await p.waitForURL(BASE + '/')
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
    for (const route of ['/', '/app', '/app/forecast', '/app/bill', '/app/appliances', '/app/history', '/app/settings']) {
      await q.goto(BASE + route); await q.waitForTimeout(500)
      assert.ok(await q.evaluate(() => document.documentElement.scrollWidth) <= 375, `page ${route} scrolls sideways on a phone`)
    }
    await q.goto(BASE + '/app')
    for (let k = 0; k < 7; k++) {      // moving parts too: Home's running current once pushed the page wider mid-animation
      await q.waitForTimeout(1000)
      assert.ok(await q.evaluate(() => document.documentElement.scrollWidth) <= 375, `Home scrolls sideways on a phone after ${k + 1}s`)
    }
    await q.screenshot({ path: path.join(SHOTS, '10-phone-home.png') })
    assert.equal(await q.locator('.tabbar a, .tabbar button').count(), 5)
    await q.click('.tab-more'); await q.waitForSelector('.sheet'); await a11y(q, 'phone menu')
    await q.screenshot({ path: path.join(SHOTS, '11-phone-more.png') })
    await q.click('.sheet a[href="/app/plan"]'); await q.waitForURL(/\/app\/plan$/)
    await q.waitForSelector('.sheet', { state: 'detached', timeout: 2000 })        // the menu closes after choosing
    await m.close()
  })
  await browser.close()
  assert.deepEqual(errors, [], `Errors in the browser:\n  ${errors.join('\n  ')}`)
  console.log('\nAll browser checks passed.')
})().catch(e => { console.error('\nFAILED:', e.message); process.exit(1) })
