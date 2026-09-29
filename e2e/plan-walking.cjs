const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'walking-trip', title: 'Milan walks', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10', status: 'upcoming', revision: 1 }
const hotel = { name: 'Confirmed hotel', latitude: 45.46, longitude: 9.19, return_to_origin: true }
const stops = ['Museum', 'Cafe'].map((title, i) => ({ id: `stop-${i}`, title, position: i, start_time: null, duration_minutes: 45, notes: null, is_fixed: false, place_latitude: 45.461 + i * .001, place_longitude: 9.191, external_place_id: null }))
async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const results = []
  try {
    for (const width of [360, 768, 1440]) for (const scenario of ['hotel-return', 'hotel-single', 'no-return', 'unmapped', 'failure', 'no-route']) {
      const origin = scenario === 'no-return' ? { ...hotel, return_to_origin: false } : hotel
      const items = scenario === 'hotel-single' ? stops.slice(0, 1) : scenario === 'unmapped' ? [stops[0], { ...stops[0], id: 'unmapped', title: 'Manual stop', place_latitude: null, place_longitude: null }, stops[1]] : stops
      const mapped = items.filter(item => item.place_latitude !== null)
      const legs = [{ distanceMeters: 100, durationSeconds: 60 }, { distanceMeters: 500, durationSeconds: 300 }, { distanceMeters: 900, durationSeconds: 540 }].slice(0, mapped.length - 1 + 1 + (origin.return_to_origin ? 1 : 0))
      let fail = scenario === 'failure'
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'walking-user' } })), project)
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'walking-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (url.pathname.startsWith('/api/')) {
          if (url.pathname === '/api/trips') return route.fulfill({ json: { trips: [trip], hasMore: false } })
          if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days: [{ id: 'day', date: '2030-05-10', day_number: 1, items }] } })
          if (url.pathname.endsWith('/origin')) return route.fulfill({ json: { origin } })
          if (url.pathname.endsWith('/route')) {
            if (fail) return route.fulfill({ status: 502, json: { error: { code: 'ROUTING_UNAVAILABLE', message: 'Fixture route outage.' } } })
            return route.fulfill({ json: { origin, route: scenario === 'no-route' ? null : { distanceMeters: legs.reduce((n, leg) => n + leg.distanceMeters, 0), durationSeconds: legs.reduce((n, leg) => n + leg.durationSeconds, 0), legs, stopIds: mapped.map(item => item.id), provider: 'Mapbox', geometry: { type: 'LineString', coordinates: [[9.19, 45.46], [9.191, 45.462]] } } } })
          }
          if (url.pathname.endsWith('/journey')) return route.fulfill({ json: { journey: null, itineraryChanged: false } })
          if (url.pathname.endsWith('/image')) return route.fulfill({ json: { image: null } })
          return route.fulfill({ json: { favorites: [], hasMore: false } })
        }
        return url.origin === base ? route.continue() : route.abort()
      })
      try {
        await page.goto(base + '/ai-guide?trip=walking-trip&day=day&view=plan')
        const summary = page.getByLabel('Day walking summary')
        if (scenario === 'failure') {
          await summary.getByText('Walking route unavailable.', { exact: false }).waitFor()
          fail = false
          await summary.getByRole('button', { name: 'Retry route' }).click()
        }
        if (scenario === 'no-route') {
          await summary.getByText('No walking route is available for this day.').waitFor()
          assert.equal(await page.getByText(/Walk \d+ min/).count(), 0)
        } else {
          await summary.getByText(/via Mapbox/).waitFor()
          await page.getByLabel('From Confirmed hotel').getByText(/Walk 1 min/).waitFor()
          if (scenario === 'unmapped') {
            assert.equal(await page.getByText('Walking unavailable: a stop has no mapped location.').count(), 2)
            assert.equal(await page.getByLabel('Walk between stops').getByText(/Walk \d/).count(), 0)
            await summary.getByText(/connecting walks are unknown/).waitFor()
          } else if (scenario !== 'hotel-single') await page.getByLabel('Walk between stops').getByText(/Walk 5 min/).waitFor()
          if (scenario === 'no-return') assert.equal(await page.getByLabel('Return to Confirmed hotel').count(), 0)
          else await page.getByLabel('Return to Confirmed hotel').getByText(scenario === 'hotel-single' ? /Walk 5 min/ : /Walk 9 min/).waitFor()
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        assert.deepEqual(errors, [])
        results.push({ width, scenario, passed: true })
      } catch (error) { results.push({ width, scenario, passed: false, error: error.message.split('\n')[0] }) }
      await page.close()
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/plan-walking-report.json'), JSON.stringify({ mockedAuthAndProviders: true, results }, null, 2))
  console.log(JSON.stringify(results))
  assert.equal(results.filter(result => !result.passed).length, 0)
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
