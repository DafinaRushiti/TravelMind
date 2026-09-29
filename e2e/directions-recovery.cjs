const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = 'http://127.0.0.1:5174'
const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'directions-trip', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10', status: 'upcoming', revision: 1 }
const item = { id: 'duomo', title: 'Duomo', position: 0, start_time: '10:00:00', duration_minutes: 60, notes: null, is_fixed: false, place_provider: 'geoapify', external_place_id: 'duomo-place', place_category: 'tourism.sights', place_address: 'Milan, Italy', place_latitude: 45.464, place_longitude: 9.191 }
const day = { id: 'directions-day', date: '2030-05-10', day_number: 1, items: [item] }
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(15000)
      const errors = []; const starts = []
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(({ project }) => {
        localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'directions-user' } }))
        window.__locationMode = 'denied'
        Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
          getCurrentPosition(success, failure) {
            if (window.__locationMode === 'denied') failure({ code: 1 })
            else success({ coords: { latitude: 45.46, longitude: 9.19, accuracy: 500 } })
          },
        } })
      }, { project })
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'directions-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (url.pathname.startsWith('/api/')) {
          let json = {}
          if (url.pathname === '/api/trips') json = { trips: [trip], hasMore: false }
          else if (url.pathname.endsWith('/itinerary')) json = { trip, days: [day] }
          else if (url.pathname.endsWith('/journey')) json = { journey: { day_id: day.id, current_item_id: item.id, progress: { duomo: 'arrived' }, revision: 1, itinerary_revision: 1 }, itineraryChanged: false }
          else if (url.pathname.endsWith('/route')) json = { route: null }
          else if (url.pathname.endsWith('/image')) json = { image: null }
          else if (url.pathname.endsWith('/directions')) {
            starts.push(route.request().postDataJSON())
            if (starts.length === 1) return route.fulfill({ status: 502, json: { error: { code: 'ROUTING_UNAVAILABLE', message: 'Walking directions are temporarily unavailable.', requestId: 'fixture-request' } } })
            json = { directions: { distanceMeters: 180, durationSeconds: 150, geometry: { type: 'LineString', coordinates: [[9.19, 45.46], [9.191, 45.464]] }, steps: [{ instruction: 'Walk toward Duomo', distanceMeters: 180, durationSeconds: 150 }] } }
          }
          return route.fulfill({ json })
        }
        return url.origin === base ? route.continue() : route.abort()
      })
      await page.goto(`${base}/ai-guide?trip=${trip.id}&day=${day.id}&view=plan`)
      await page.getByRole('button', { name: 'Walking directions', exact: true }).click()
      const panel = page.getByRole('region', { name: 'Walking directions' })
      await panel.getByRole('button', { name: 'Use my location', exact: true }).click()
      await panel.getByText(/Location permission was denied/).waitFor()
      assert.equal(starts.length, 0, 'Permission denial must not request a route')
      await page.evaluate(() => { window.__locationMode = 'available' })
      await panel.getByRole('button', { name: 'Use my location', exact: true }).click()
      await panel.getByText('Walking directions are temporarily unavailable.', { exact: true }).waitFor()
      await panel.getByRole('button', { name: 'Use my location', exact: true }).click()
      await panel.getByText('Walk toward Duomo', { exact: false }).waitFor()
      assert.equal(starts.length, 2)
      assert.deepEqual(starts[1].position, { latitude: 45.46, longitude: 9.19 }, 'Device coordinates are preserved, including approximate positions')
      assert.equal(starts[1].target_item_id, item.id)
      assert.equal(await panel.getByRole('alert').count(), 0, 'Retry clears the previous error')
      assert.ok(await panel.getByRole('link', { name: 'Open in maps app' }).isVisible())
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
      assert.deepEqual(errors, [])
      await page.close()
      console.log(`${width}px: denied location, approximate device coordinates, provider failure, successful retry, fallback and overflow passed`)
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
