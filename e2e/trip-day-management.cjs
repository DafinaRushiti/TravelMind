const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
// Browser-only API/auth fixtures. Real database behavior is checked separately in SQL.
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(15000)
      let trip = { id: 'day-trip', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-01', end_date: '2030-05-03', revision: 7 }
      const days = [1, 2, 3].map(day_number => ({ id: `day-${day_number}`, day_number, date: `2030-05-0${day_number}`, items: [] }))
      const writes = []; const plans = []; const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'day-user' } })), { project })
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'day-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        let json = { journey: null, origin: null, route: null, favorites: [], hasMore: false }
        if (url.pathname === '/api/trips') json = { trips: [trip], hasMore: false }
        else if (url.pathname.endsWith('/itinerary')) json = { trip, days }
        else if (url.pathname.endsWith('/day-review')) json = { review: { trip_id: trip.id, expected_revision: 7, date: '2030-05-04', old_end_date: '2030-05-03', end_date: '2030-05-04', extend: true } }
        else if (url.pathname.endsWith('/reviewed-days')) {
          writes.push(route.request().postDataJSON())
          trip = { ...trip, end_date: '2030-05-04', revision: 8 }
          days.push({ id: 'day-4', day_number: 4, date: '2030-05-04', items: [] })
          json = { trip, day: days[3] }
        } else if (url.pathname.endsWith('/day-proposals')) {
          plans.push(route.request().postDataJSON())
          return route.fulfill({ status: 422, json: { error: { code: 'SAVED_DAY_CLARIFICATION', message: 'Which places would you like?' } } })
        }
        return route.fulfill({ json })
      })
      await page.goto(`${base}/ai-guide?trip=day-trip&day=day-3&view=guide`)
      await page.getByRole('option', { name: /Day 3/ }).waitFor({ state: 'attached' })
      async function send(message) {
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
      }
      await send('extend the trip by one day')
      assert.equal(await page.getByLabel('New day date').inputValue(), '2030-05-04')
      await page.getByRole('button', { name: 'Review day', exact: true }).click()
      await page.getByRole('button', { name: 'Confirm day change' }).waitFor()
      assert.equal(writes.length, 0)
      await page.getByRole('button', { name: 'Confirm day change' }).click()
      await page.waitForURL(/day=day-4/)
      assert.deepEqual(writes, [{ date: '2030-05-04', expected_revision: 7, extend: true }])
      await page.getByRole('button', { name: 'Guide', exact: true }).click()
      await send('plan day 1 with 2 sights and a cafe')
      await page.getByText('Which places would you like?', { exact: true }).waitFor()
      assert.equal(plans[0].preferences, 'plan day 1 with 2 sights and a cafe')
      assert.deepEqual(plans[0].day_ids, ['day-1'])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
      assert.deepEqual(errors, [])
      console.log(`PASS T6 reviewed extension and empty-day targeting at ${width}px (mocked API)`)
      await page.close()
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
