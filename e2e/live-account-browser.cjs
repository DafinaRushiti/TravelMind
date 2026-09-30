// Real signed-in UI and providers. Credentials stay in the process environment.
// The default run prepares unsaved proposals; TM_LIVE_ALLOW_WRITES=1 also saves
// and deletes a uniquely named QA trip. Existing saved trips are never modified.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Local app only')
const reportName = process.env.TM_LIVE_REPORT_NAME || 'live-account-browser-report.json'
assert.equal(path.basename(reportName), reportName, 'Report name must stay inside artifacts')
const artifact = path.join(__dirname, '.artifacts', reportName)
const report = { realAuth: true, realAi: true, realPlaces: true, createdAt: new Date().toISOString(), checks: [], pageErrors: [] }
const qaTitle = `QA Browser ${Date.now()}`

async function run() {
  assert(process.env.TM_SMOKE_EMAIL && process.env.TM_SMOKE_PASSWORD, 'Set TM_SMOKE_EMAIL and TM_SMOKE_PASSWORD')
  const browser = await chromium.launch({ channel: process.env.TRAVELMIND_BROWSER_CHANNEL || 'msedge', headless: true })
  let qaTripId = null
  let loginContext
  let state
  const flush = () => { fs.mkdirSync(path.dirname(artifact), { recursive: true }); fs.writeFileSync(artifact, JSON.stringify(report, null, 2)) }
  async function check(name, fn) {
    try { await fn(); report.checks.push({ name, passed: true }); console.log(`${name}: PASS`) }
    catch (error) { report.checks.push({ name, passed: false, error: error.message }); console.log(`${name}: FAIL ${error.message.split('\n')[0]}`) }
    flush()
  }
  async function newPage() {
    const context = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    page.setDefaultTimeout(30000)
    page.on('pageerror', error => report.pageErrors.push(error.message))
    page.on('request', request => { if (new URL(request.url()).pathname.endsWith('/day-preview') && request.method() === 'POST') report.dayPreferences = request.postDataJSON()?.preferences })
    page.on('response', async response => {
      const endpoint = new URL(response.url()).pathname
      if (!endpoint.startsWith('/api/') || response.request().method() !== 'POST') return
      report.api ??= []
      const entry = { endpoint, status: response.status() }
      report.api.push(entry)
      if (!response.ok()) entry.error = (await response.json().catch(() => null))?.error
    })
    return page
  }
  async function describe(page, sentence) {
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/ai/planning-context' && r.request().method() === 'POST')
    await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(sentence)
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    assert.equal((await response).status(), 200, 'Real brief extraction must succeed')
  }
  try {
    await check('real-sign-in', async () => {
      loginContext = await browser.newContext()
      const page = await loginContext.newPage()
      await page.goto(base + '/login')
      await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
      await page.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await page.waitForURL(base + '/')
      state = await loginContext.storageState() // In memory only; never written to artifacts.
    })
    if (!state) return
    await check('automatic-exact-three-stop-mix-and-times', async () => {
      const page = await newPage()
      try {
        await page.goto(base + '/ai-guide')
        await page.getByRole('button', { name: 'Plan for me', exact: true }).click()
        const selected = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/select-places') && r.request().method() === 'POST', { timeout: 90000 }).catch(error => error)
        const scheduled = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/day-preview') && r.request().method() === 'POST', { timeout: 90000 }).catch(error => error)
        const sentence = 'Plan a one-day trip to Pristina, Kosovo on 15 May 2027. Exactly three stops: breakfast at 08:30, one sight, and dinner at 18:00. Balanced walking. No hotel or bookings.'
        await describe(page, sentence)
        const selectionResponse = await selected
        if (selectionResponse instanceof Error) throw selectionResponse
        assert.equal(selectionResponse.status(), 200)
        const selection = await selectionResponse.json()
        report.selectedPlaces = selection.places.map(place => ({ id: place.id, name: place.name, category: place.category }))
        const scheduleResponse = await scheduled
        if (scheduleResponse instanceof Error) throw scheduleResponse
        const schedule = await scheduleResponse.json()
        assert.equal(scheduleResponse.status(), 200, schedule.error?.message ?? 'Real day preview must succeed')
        report.dayPreview = { provisional: schedule.preview.provisional_schedule, times: schedule.preview.items.map(item => item.start_time) }
        await page.getByRole('heading', { name: 'Review before saving', exact: true }).waitFor({ timeout: 90000 })
        const review = page.getByRole('region', { name: 'Confirm new trip' })
        assert.equal(await review.getByRole('button', { name: /^Allow .* km on/ }).count(), 0, 'Balanced limit must not need an unrequested increase')
        await review.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 60000 })
        const stops = await review.locator('ol > li').allTextContents()
        report.automatic = { stopCount: stops.length, stopTimes: stops.map(stop => /\d{2}:\d{2}/.exec(stop)?.[0]), categories: selection.places.map(place => place.category) }
        assert.equal(stops.length, 3)
        assert(stops.some(stop => stop.includes('08:30')), 'Breakfast must retain 08:30 even after schedule recovery')
        assert(stops.some(stop => stop.includes('18:00')), 'Dinner must retain 18:00 even after schedule recovery')
        assert(selection.places.some(place => place.category.startsWith('tourism.sights')), 'A sight must not become coffee')
        assert(selection.places.filter(place => place.category.startsWith('catering')).length === 2, 'Exactly two eating stops')
        if (process.env.TM_LIVE_ALLOW_WRITES !== '1') return
        await review.getByRole('button', { name: 'Discard review', exact: true }).click()
        await page.getByRole('textbox', { name: 'New trip name' }).fill(qaTitle)
        await review.getByRole('button', { name: 'Prepare final review', exact: true }).click()
        await review.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 60000 })
        const applied = page.waitForResponse(r => /\/api\/ai\/new-trip\/proposals\/[^/]+\/apply$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST')
        await review.getByRole('button', { name: 'Confirm and create trip', exact: true }).click()
        const saved = await applied
        assert.equal(saved.status(), 200)
        qaTripId = (await saved.json()).proposal.trip_id
        assert(qaTripId)
        await page.goto(base + '/trips/' + qaTripId)
        await page.getByRole('button', { name: 'Start Journey', exact: true }).click()
        await page.getByRole('button', { name: "I'm here · Confirm arrival", exact: true }).click()
        if (process.env.TM_LIVE_TEST_GUIDE === '1') {
          await page.getByRole('button', { name: 'Guide', exact: true }).click()
          const cityResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/api/ai/chat' && r.request().method() === 'POST', { timeout: 60000 })
          await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('What is Pristina known for as a city?')
          await page.getByRole('button', { name: 'Send', exact: true }).click()
          const city = await cityResponse
          const cityBody = await city.json()
          assert.equal(city.status(), 200, 'City question must reach the general AI chat')
          assert.match(cityBody.reply, /pristina/i)
          report.cityGuide = { status: city.status(), reply: cityBody.reply }
          await page.getByRole('button', { name: 'Plan', exact: true }).click()
          const placeResponse = page.waitForResponse(r => /\/api\/trips\/[^/]+\/days\/[^/]+\/journey\/guide$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 60000 })
          await page.getByRole('button', { name: 'Explain this place', exact: true }).click()
          const place = await placeResponse
          const placeBody = await place.json()
          assert.equal(place.status(), 200, 'Current-stop guide must succeed')
          assert.equal(placeBody.kind, 'explanation')
          assert(placeBody.name && placeBody.item_id)
          await page.getByRole('heading', { name: `About ${placeBody.name}` }).waitFor()
          report.placeGuide = { status: place.status(), name: placeBody.name, grounded: placeBody.grounded, sourceCount: placeBody.sources.length, explanation: placeBody.explanation }
          await page.getByRole('button', { name: 'Plan', exact: true }).click()
        }
        await page.getByRole('button', { name: 'Mark visited', exact: true }).click()
        await page.getByText(/1 of 3 complete/).waitFor()
        await page.reload()
        await page.getByText(/1 of 3 complete/).waitFor()
        for (let i = 0; i < 2; i++) {
          await page.getByRole('button', { name: 'Skip stop', exact: true }).click()
          await page.getByText(new RegExp(`${i + 2} of 3 complete`)).waitFor()
        }
        await page.getByText(/3 of 3 complete.*Day complete/).waitFor()
        await page.reload()
        await page.getByText(/3 of 3 complete.*Day complete/).waitFor()
        report.savedJourney = { saved: true, refreshPreserved: true, completed: true }
      } finally { report.automaticAlerts = await page.getByRole('alert').allTextContents(); await page.context().close() }
    })
    await check('guided-real-day-and-responsive-review', async () => {
      const page = await newPage()
      try {
        await page.goto(base + '/ai-guide')
        await page.getByRole('button', { name: 'Choose with me', exact: true }).click()
        await describe(page, 'Paris France on 20 May 2027 for one day. Three central sights and balanced walking. Help me choose.')
        await page.getByRole('button', { name: 'Find places', exact: true }).click()
        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Include in preview', exact: true }).first().click()
        await page.getByText('3 places included in this unsaved preview.', { exact: true }).waitFor()
        await page.getByRole('button', { name: 'Schedule selected places in Plan', exact: true }).click()
        await page.getByRole('button', { name: 'Suggest day plan', exact: true }).click()
        await page.getByText(/Unsaved preview · 2027-05-20/).waitFor({ timeout: 60000 })
        await page.getByRole('button', { name: 'Add this day to trip preview', exact: true }).click()
        await page.getByRole('button', { name: 'Guide', exact: true }).click()
        await page.getByRole('textbox', { name: 'New trip name' }).fill(qaTitle + ' Unsaved')
        await page.getByRole('button', { name: 'Prepare final review', exact: true }).click()
        await page.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 60000 })
        assert.equal(await page.getByRole('region', { name: 'Confirm new trip' }).locator('ol > li').count(), 3)
        for (const width of [375, 768, 1440]) {
          await page.setViewportSize({ width, height: 900 })
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
          assert(await page.getByRole('textbox', { name: 'Ask AI Guide' }).isVisible())
        }
        await page.getByRole('button', { name: 'Discard review', exact: true }).click()
      } finally { await page.context().close() }
    })
  } finally {
    if (qaTripId && state) await check('remove-own-qa-trip', async () => {
      const page = await newPage()
      try {
        await page.goto(base + '/trips')
        const options = page.locator(`summary[aria-label="Options for ${qaTitle}"]`)
        await options.waitFor()
        const card = options.locator('xpath=ancestor::article')
        assert(await card.locator(`a[href*="${qaTripId}"]`).count(), 'Verify QA trip identity before deletion')
        page.once('dialog', async dialog => { assert(dialog.message().includes(qaTitle)); await dialog.accept() })
        await options.click()
        const deleted = page.waitForResponse(r => new URL(r.url()).pathname === '/api/trips/' + qaTripId && r.request().method() === 'DELETE')
        await card.getByRole('button', { name: 'Delete trip', exact: true }).click()
        assert.equal((await deleted).status(), 204)
      } finally { await page.context().close() }
    })
    flush()
    await browser.close()
    if (report.checks.some(check => !check.passed) || report.pageErrors.length) process.exitCode = 1
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
