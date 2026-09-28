const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = 'http://127.0.0.1:5174'
const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
const city = { id: 'city', name: 'Milan', country: 'Italy', latitude: 45.464, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }
const date = '2030-05-10'
const places = [{ id: 'museum', name: 'Museum', address: 'Milan', latitude: 45.465, longitude: 9.192, category: 'tourism.sights', provider: 'Geoapify', attribution: 'Fixture Geoapify' }, { id: 'cafe', name: 'Cafe', address: 'Milan', latitude: 45.466, longitude: 9.193, category: 'catering.cafe', provider: 'Geoapify', attribution: 'Fixture Geoapify' }]
const items = places.map((place, index) => ({ ...place, place_id: place.id, start_time: index ? '11:00' : '09:00', duration_minutes: 60, duration_is_suggestion: true }))
const origin = { query: 'Test Hotel', name: 'Test Hotel', address: 'Via Test 1, Milan', external_place_id: 'hotel', latitude: 45.463, longitude: 9.189, kind: 'stay', provider: 'geoapify', return_to_origin: false }
async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); const errors = []; const reviewed = []; let savedOrigin = null
      page.setDefaultTimeout(15000); page.on('pageerror', error => { errors.push(error.message); console.log('Browser error:', error.message) })
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'origin-review' } } })
        if (url.hostname === 'api.mapbox.com' && url.pathname.includes('/styles/')) return route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: {} })
        if (url.pathname.startsWith('/api/')) {
          const body = route.request().postDataJSON() ?? {}; let json = {}
          if (url.pathname === '/api/trips') json = { trips: [], hasMore: false }
          else if (url.pathname === '/api/ai/planning-context') json = { context: { destination: 'Milan', start_date: date, end_date: date, selected_day: date, interests: ['art'], pace: 'balanced', max_walking_km: 4, commitments: [] }, questions: [] }
          else if (url.pathname === '/api/destinations/search') json = { destinations: [city] }
          else if (url.pathname === '/api/destinations/trip-preview') json = { destination: city, days: [{ date, day_number: 1 }], saved: false }
          else if (url.pathname.endsWith('/origin-search')) json = { choices: [{ id: 'hotel', name: origin.name, address: origin.address, latitude: origin.latitude, longitude: origin.longitude, attribution: 'Fixture Geoapify' }] }
          else if (url.pathname.endsWith('/select-places')) json = { places, days: [{ date, place_ids: places.map(place => place.id) }] }
          else if (url.pathname.endsWith('/day-preview') || url.pathname.endsWith('/review-day-preview')) {
            const selectedOrigin = body.origin ? { ...origin, return_to_origin: body.origin.return_to_origin } : null
            if (url.pathname.endsWith('/review-day-preview')) reviewed.push(body)
            json = { preview: { destination: city, origin: selectedOrigin, day_date: date, items, route: { geometry: { type: 'LineString', coordinates: [...(selectedOrigin ? [[origin.longitude, origin.latitude]] : []), ...places.map(place => [place.longitude, place.latitude]), ...(selectedOrigin?.return_to_origin ? [[origin.longitude, origin.latitude]] : [])] }, distanceMeters: selectedOrigin ? 1800 : 1000, durationSeconds: 1200 }, route_unavailable: false, saved: false } }
          } else if (url.pathname.endsWith('/multi-day-proposals')) {
            savedOrigin = body.origin ? { ...origin, return_to_origin: body.origin.return_to_origin } : null
            json = { proposal: { id: '00000000-0000-4000-8000-000000000001', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', start_date: date, end_date: date, day_date: date, expires_at: '2099-01-01T00:00:00Z', status: 'pending', trip_id: null, origin: savedOrigin, operations: [], multi_day_operations: items.map(item => ({ dayDate: date, placeId: item.place_id, name: item.name, startTime: item.start_time, durationMinutes: item.duration_minutes })) } }
          } else if (url.pathname === '/api/favorites') json = { favorites: [], hasMore: false }
          else if (url.pathname.endsWith('/image')) json = { image: null }
          return route.fulfill({ json })
        }
        if (url.origin === base) return route.continue()
        return route.abort()
      })
      await page.goto(base)
      await page.evaluate(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'origin-review', email: 'origin@example.test' } })), { project })
      await page.goto(base + '/ai-guide')
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('Milan for one day on 10 May 2030, art please')
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).press('Enter')
      await page.getByRole('heading', { name: 'Review before saving' }).waitFor().catch(async error => { console.log((await page.locator('body').innerText()).slice(-3500)); throw error })
      await page.getByText('Add a hotel or starting point (optional)', { exact: true }).click()
      await page.getByRole('textbox', { name: 'Hotel name or address' }).fill('Test Hotel')
      await page.getByRole('button', { name: 'Find starting place' }).click()
      await page.getByRole('button', { name: 'Start here', exact: true }).click()
      await page.getByText('Starting at Test Hotel', { exact: true }).waitFor()
      assert.equal(await page.getByText('Starting at Test Hotel', { exact: true }).evaluate(element => element.closest('details').open), false, 'Confirmed hotel drawer closes')
      await page.getByRole('heading', { name: 'Review before saving' }).waitFor()
      assert.equal(reviewed.at(-1).items[0].start_time, '09:00', 'Origin changes retain visit times')
      assert.equal(savedOrigin.return_to_origin, false, 'Return walk is not assumed')
      await page.getByRole('button', { name: /^map$/i }).click()
      await page.getByRole('button', { name: /Start marker.*Test Hotel/ }).waitFor()
      await page.getByRole('button', { name: /Finish marker.*Cafe/ }).waitFor()
      await page.getByRole('button', { name: /^guide$/i }).click()
      await page.getByText('Starting at Test Hotel', { exact: true }).click()
      await page.getByRole('checkbox', { name: /Include a walk back/ }).check()
      await page.getByRole('heading', { name: 'Review before saving' }).waitFor()
      assert.equal(reviewed.at(-1).origin.return_to_origin, true)
      await page.getByRole('button', { name: /^map$/i }).click()
      await page.getByRole('button', { name: /Start and finish marker.*Test Hotel/ }).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
      assert.deepEqual(errors, [])
      fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
      await page.screenshot({ path: path.join(__dirname, `.artifacts/origin-map-${width}.png`), fullPage: true })
      await page.close(); console.log(`Origin flow passed at ${width}px`)
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
