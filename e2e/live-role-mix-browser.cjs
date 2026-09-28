// Signed-in UI with real AI/place/routing providers; never saves a trip.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname))
const scenarios = [
  { city: 'Pristina Kosovo', mix: 'Exactly three stops: breakfast at 08:30, one sight, dinner at 18:00', counts: [2, 0, 1], times: ['08:30', '18:00'] },
  { city: 'Paris France', mix: 'Exactly five stops: one cafe at 15:00, two sights, breakfast at 09:00 and dinner at 19:00', counts: [2, 1, 2], times: ['09:00', '15:00', '19:00'] },
  { city: 'Tokyo Japan', mix: 'Exactly four stops: two cafes at 10:00 and 15:30 and two sights. No restaurants or meals', counts: [0, 2, 2], times: ['10:00', '15:30'] },
]
const report = { realAi: true, realPlaces: true, realRouting: true, tripCreated: false, results: [] }
async function run() {
  assert(process.env.TM_SMOKE_EMAIL && process.env.TM_SMOKE_PASSWORD)
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const login = await browser.newContext()
    const page = await login.newPage()
    await page.goto(base + '/login')
    await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await page.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(base + '/')
    const state = await login.storageState()
    await login.close()
    for (const scenario of scenarios.filter(scenario => !process.env.TM_ROLE_CITY || scenario.city.startsWith(process.env.TM_ROLE_CITY))) {
      const context = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 } })
      const page = await context.newPage()
      page.setDefaultTimeout(90000)
      const result = { city: scenario.city, passed: false, errors: [] }
      page.on('pageerror', error => result.errors.push(error.message))
      try {
        await page.goto(base + '/ai-guide')
        await page.getByRole('button', { name: 'Plan for me', exact: true }).click()
        const pending = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/select-places') && r.request().method() === 'POST').catch(e => e)
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(`Plan ${scenario.city} for one day on 20 May 2027. ${scenario.mix}. Balanced walking. No hotel or bookings.`)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        const response = await pending
        if (response instanceof Error) throw response
        const selection = await response.json()
        result.preferences = response.request().postDataJSON().interests
        assert.equal(response.status(), 200, selection.error?.message)
        result.places = selection.places.map(p => ({ id: p.id, name: p.name, category: p.category }))
        const counts = ['catering.restaurant', 'catering.cafe', 'tourism.sights'].map(prefix => selection.places.filter(p => p.category.startsWith(prefix)).length)
        assert.deepEqual(counts, scenario.counts, 'Provider categories must match requested mix')
        await page.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 180000 })
        const review = page.getByRole('region', { name: 'Confirm new trip' })
        const stops = await review.locator('ol > li').allTextContents()
        assert.equal(stops.length, scenario.counts.reduce((a, b) => a + b, 0))
        for (const time of scenario.times) assert(stops.some(stop => stop.includes(time)), `Review must retain ${time}`)
        for (const time of scenario.times) {
          const stop = stops.find(stop => stop.includes(time))
          const place = selection.places.find(place => stop.includes(`· ${place.name} ·`))
          assert(place, 'Reviewed timed stop must be one of the verified selected places')
          const coffee = scenario.counts[0] === 0 || ['15:00', '15:30'].includes(time)
          assert(place.category.startsWith(coffee ? 'catering.cafe' : 'catering.restaurant'), 'Requested time must belong to the correct meal/coffee category')
        }
        result.review = stops
        for (const width of [375, 768, 1440]) {
          await page.setViewportSize({ width, height: 900 })
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        }
        await review.getByRole('button', { name: 'Discard review', exact: true }).click()
        assert.deepEqual(result.errors, [])
        result.passed = true
      } catch (error) { result.error = error.message }
      finally { await context.close() }
      report.results.push(result)
      fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
      fs.writeFileSync(path.join(__dirname, '.artifacts/live-role-mix-browser-report.json'), JSON.stringify(report, null, 2))
      console.log(`${scenario.city}: ${result.passed ? 'PASS' : 'FAIL ' + result.error}`)
      // A failed assertion can leave the real schedule request running server-side.
      await new Promise(resolve => setTimeout(resolve, 25000))
    }
  } finally { await browser.close() }
  if (report.results.some(r => !r.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
