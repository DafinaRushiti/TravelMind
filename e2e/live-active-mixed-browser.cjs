const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BASE_URL || 'http://localhost:5173'
const api = parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_API_URL || 'http://localhost:3000'
const report = { realAuth: true, realAi: true, realPlaces: true, savedTripModified: false, passed: false, pageErrors: [] }
async function run() {
  assert(process.env.TM_SMOKE_EMAIL && process.env.TM_SMOKE_PASSWORD, 'Set TM_SMOKE_EMAIL and TM_SMOKE_PASSWORD')
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(30000)
    page.on('pageerror', error => report.pageErrors.push(error.message))
    await page.goto(base + '/login')
    await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await page.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(base + '/')
    const state = await page.context().storageState()
    const stored = state.origins.flatMap(origin => origin.localStorage).find(item => item.name.endsWith('-auth-token'))
    const token = JSON.parse(stored.value).access_token // Keep credentials/session in memory.
    async function read(endpoint) {
      const response = await page.request.get(api + endpoint, { headers: { Authorization: `Bearer ${token}` } })
      assert(response.ok(), `Read failed (${response.status()})`)
      return response.json()
    }
    // Reuse the single Pristina trip authorized for external AI testing.
    const { trips } = await read('/api/trips')
    const trip = trips.find(trip => trip.title === (process.env.TM_SMOKE_TRIP_TITLE || 'Pristina trip'))
    assert(trip, 'The authorized saved trip must exist')
    const before = await read(`/api/trips/${trip.id}/itinerary`)
    const requested = [2, 3].map(number => before.days.find(day => day.day_number === number))
    assert(requested.every(Boolean), 'The saved trip needs days 2 and 3')
    const journeys = await Promise.all(requested.map(day => read(`/api/trips/${trip.id}/days/${day.id}/journey`)))
    let activeDay = requested[journeys.findIndex(state => state.journey)]
    if (!activeDay) for (const day of before.days.filter(day => !requested.some(target => target.id === day.id))) {
      if ((await read(`/api/trips/${trip.id}/days/${day.id}/journey`)).journey) { activeDay = day; break }
    }
    assert(activeDay, 'The authorized trip needs an existing journey; this script never starts one')
    const activeBefore = await read(`/api/trips/${trip.id}/days/${activeDay.id}/journey`)
    await page.goto(`${base}/ai-guide?trip=${trip.id}&day=${activeDay.id}`)
    await page.getByRole('heading', { name: 'Your journey', exact: true }).waitFor()
    const message = 'Please prepare additions on day 2 and day 3: one cafe, two sights, breakfast and dinner on each day. Choose verified places and suitable times. Keep every existing stop and journey progress. I want to review before saving.'
    const pending = page.waitForResponse(response => new URL(response.url()).pathname === '/api/ai/itinerary/day-proposals' && response.request().method() === 'POST', { timeout: 180000 })
    await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    const response = await pending
    const body = await response.json()
    if (!response.ok()) { report.status = response.status(); report.errorCode = body.error?.code; report.stage = body.error?.details?.stage; report.feedback = body.error?.details?.feedback }
    assert.equal(response.status(), 200, body.error?.message || 'A verified mixed proposal must be prepared')
    assert.deepEqual(body.proposal.days.map(day => day.day_id), requested.map(day => day.id))
    report.days = body.proposal.days.map((day, index) => {
      const roles = day.items.map(item => item.role).sort()
      assert.deepEqual(roles, ['breakfast', 'coffee', 'dinner', 'sight', 'sight'])
      for (const old of requested[index].items) {
        const retained = day.full_schedule.find(item => item.item_id === old.id)
        assert(retained, 'Every existing visit must be retained')
        if (old.start_time && old.duration_minutes) {
          assert.equal(retained.start_time, old.start_time.slice(0, 5))
          assert.equal(retained.duration_minutes, old.duration_minutes)
        }
      }
      if (journeys[index].journey) assert.deepEqual(day.full_schedule.slice(0, requested[index].items.length).map(item => item.item_id), requested[index].items.map(item => item.id))
      return { added: day.items.length, retained: day.retained_stop_count, roles }
    })
    const review = page.getByRole('region', { name: 'Saved day proposal' })
    await review.getByRole('button', { name: 'Confirm and save these stops', exact: true }).waitFor()
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
    }
    await review.getByRole('button', { name: 'Discard proposal', exact: true }).click()
    assert.deepEqual(await read(`/api/trips/${trip.id}/itinerary`), before)
    assert.deepEqual(await Promise.all(requested.map(day => read(`/api/trips/${trip.id}/days/${day.id}/journey`))), journeys)
    assert.deepEqual(await read(`/api/trips/${trip.id}/days/${activeDay.id}/journey`), activeBefore)
    assert.deepEqual(report.pageErrors, [])
    report.passed = true
    console.log('Real active-journey two-day mixed review: PASS; saved visits and progress unchanged')
  } catch (error) { report.error = error.message; process.exitCode = 1; console.error(error.message) }
  finally {
    fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
    fs.writeFileSync(path.join(__dirname, '.artifacts/live-active-mixed-browser-report.json'), JSON.stringify(report, null, 2))
    await browser.close()
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
