const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const base = process.env.TRAVELMIND_BASE_URL || 'http://localhost:5173'
const report = { realAuth: true, realAi: true, realPlaces: true, tripCreated: false, passed: false, pageErrors: [] }
async function run() {
  assert(process.env.TM_SMOKE_EMAIL && process.env.TM_SMOKE_PASSWORD, 'Set TM_SMOKE_EMAIL and TM_SMOKE_PASSWORD')
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(30000)
    page.on('pageerror', error => report.pageErrors.push(error.message))
    let clarified = false
    let prematureSelection = false
    page.on('request', request => { if (!clarified && new URL(request.url()).pathname.endsWith('/select-places')) prematureSelection = true })
    await page.goto(base + '/login')
    await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await page.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(base + '/')
    await page.goto(base + '/ai-guide')
    await page.getByRole('button', { name: 'Plan for me', exact: true }).click()
    async function send(message) {
      const pending = page.waitForResponse(response => new URL(response.url()).pathname === '/api/ai/planning-context' && response.request().method() === 'POST')
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      const response = await pending
      assert.equal(response.status(), 200)
      return response.json()
    }
    const first = await send('Rome Italy from 20 May to 22 May 2027. Six stops in total across the whole three-day trip, not six stops each day. I like art and sights, balanced walking. No hotel or bookings.')
    assert.equal(first.context.total_stops, 6)
    assert.equal(first.context.stops_per_day, null)
    assert(first.questions.some(question => /split/.test(question)))
    await page.getByText(/6 stops for the whole trip.*split/).first().waitFor()
    assert.equal(prematureSelection, false)
    clarified = true
    const selected = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/select-places') && response.request().method() === 'POST', { timeout: 120000 }).catch(error => error)
    const second = await send('Two stops per day please.')
    assert.equal(second.context.stops_per_day, 2)
    const selectionResponse = await selected
    if (selectionResponse instanceof Error) throw selectionResponse
    const selection = await selectionResponse.json()
    assert.equal(selectionResponse.status(), 200, selection.error?.message)
    assert.equal(selectionResponse.request().postDataJSON().target_stops_per_day, 2)
    assert.equal(selection.days.length, 3)
    assert.deepEqual(selection.days.map(day => day.place_ids.length), [2, 2, 2])
    await page.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 180000 })
    const review = page.getByRole('region', { name: 'Confirm new trip' })
    assert.equal(await review.locator('ol > li').count(), 6)
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
    }
    await review.getByRole('button', { name: 'Discard review', exact: true }).click()
    assert.deepEqual(report.pageErrors, [])
    report.passed = true
    report.dailyCounts = [2, 2, 2]
    report.reviewCount = 6
    console.log('Real count scope, clarification and six-stop exact review: PASS')
  } catch (error) { report.error = error.message; process.exitCode = 1; console.error(error.message) }
  finally {
    fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
    fs.writeFileSync(path.join(__dirname, '.artifacts/live-count-scope-browser-report.json'), JSON.stringify(report, null, 2))
    await browser.close()
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
