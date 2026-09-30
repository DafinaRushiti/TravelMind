const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const dates = ['2026-09-29', '2026-09-30', '2026-10-01']
const city = { id: 'prizren', name: 'Prizren', country: 'Kosovo', latitude: 42.213, longitude: 20.739, timezone: 'Europe/Belgrade', provider: 'Mapbox' }
const categories = ['catering.restaurant', 'tourism.sights', 'tourism.sights', 'tourism.sights', 'catering.cafe', 'tourism.sights', 'catering.restaurant']
const times = ['08:00', '10:00', '11:15', '13:00', '15:00', '16:15', '19:00']
const places = dates.flatMap((date, day) => categories.map((category, index) => ({ id: `place-${day}-${index}`, name: `Day ${day + 1} ${index === 0 ? 'breakfast' : index === 4 ? 'coffee' : index === 6 ? 'dinner' : `sight ${index}`}`, category, address: 'Fixture Prizren', latitude: 42.213, longitude: 20.739, provider: 'Geoapify', attribution: 'Fixture Geoapify' })))
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(15000)
      const errors = []; const selections = []; const previews = []; const reviews = []
      let saved = false; let proposal
      page.on('pageerror', error => { errors.push(error.message); console.error('Browser error:', error.message) })
      await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'planning-user' } })), { project })
      await page.route('**/*', route => {
        const url = new URL(route.request().url()); const body = route.request().postDataJSON() || {}
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'planning-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        let json = {}
        if (url.pathname === '/api/trips') json = { trips: [], hasMore: false }
        else if (url.pathname === '/api/favorites') json = { favorites: [], hasMore: false }
        else if (url.pathname.endsWith('/planning-context')) json = { context: { destination: 'Prizren', start_date: dates[0], end_date: dates[2], interests: ['breakfast, dinner, coffee at 15:00 and sights'], pace: 'relaxed', stops_per_day: 7, max_walking_km: 2.5, commitments: [] }, questions: [] }
        else if (url.pathname.endsWith('/destinations/search')) json = { destinations: [city] }
        else if (url.pathname.endsWith('/trip-preview')) json = { destination: city, days: dates.map((date, index) => ({ date, day_number: index + 1 })), saved: false }
        else if (url.pathname.endsWith('/select-places')) {
          selections.push(body)
          if (selections.length === 1) return route.fulfill({ status: 502, json: { error: { code: 'PLACES_UNAVAILABLE', message: 'Verified place search is temporarily unavailable.' } } })
          json = { places, days: dates.map((date, index) => ({ date, place_ids: places.slice(index * 7, index * 7 + 7).map(place => place.id) })) }
        } else if (url.pathname.endsWith('/day-preview')) {
          previews.push(body)
          const day = dates.indexOf(body.day_date)
          json = { preview: { destination: city, day_date: body.day_date, max_walking_km: body.constraints.maxWalkingKm, items: body.place_ids.map((id, index) => ({ ...places.find(place => place.id === id), place_id: id, start_time: times[index], duration_minutes: 45, duration_is_suggestion: true })), route: { distanceMeters: 2600 + day * 100, durationSeconds: 1800, geometry: { type: 'LineString', coordinates: [[20.739, 42.213], [20.74, 42.214]] } }, route_unavailable: false, saved: false } }
        } else if (url.pathname.endsWith('/multi-day-proposals')) {
          reviews.push(body)
          if (reviews.length === 1) return route.fulfill({ status: 422, json: { error: { code: 'WALKING_LIMIT_UNVERIFIED', message: 'The checked route is now 2.9 km.', details: { day_date: dates[0], distance_meters: 2900 } } } })
          proposal = { id: '00000000-0000-4000-8000-000000000001', title: body.title, destination_name: city.name, destination_country: city.country, start_date: dates[0], end_date: dates[2], day_date: dates[0], expires_at: new Date(Date.now() + 600000).toISOString(), status: 'pending', trip_id: null, operations: [], multi_day_operations: body.days.flatMap(day => day.items.map(item => ({ dayDate: day.date, placeId: item.place_id, name: places.find(place => place.id === item.place_id).name, startTime: item.start_time, durationMinutes: item.duration_minutes }))) }
          json = { proposal }
        } else if (url.pathname.endsWith('/apply')) { saved = true; json = { proposal: { ...proposal, status: 'applied', trip_id: 'saved-trip' } } }
        return route.fulfill({ json })
      })
      await page.goto(`${base}/ai-guide`)
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('Prizren from 29 September to 1 October 2026, seven stops each day: breakfast, dinner and coffee at 3 pm. Less walking please.')
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      await page.getByRole('button', { name: 'Try again', exact: true }).click().catch(async error => { console.error((await page.locator('body').innerText()).slice(-4000)); throw error })
      await page.getByRole('heading', { name: 'Review before saving' }).waitFor()
      assert.equal(saved, false)
      assert.equal(selections[1].target_stops_per_day, 7)
      assert.equal(selections[1].max_walking_km, 2.5)
      assert.equal(previews.length, 3)
      for (const preview of previews) {
        assert.equal(preview.place_ids.length, 7)
        assert.equal(preview.allow_fewer, false)
        assert.match(preview.preferences, /15:00/)
      }
      for (let index = 0; index < dates.length; index++) await page.getByRole('button', { name: `Allow ${(2.6 + index * .1).toFixed(1)} km on ${dates[index]}`, exact: true }).click()
      await page.getByRole('button', { name: `Allow 2.9 km on ${dates[0]}`, exact: true }).waitFor()
      assert.equal(saved, false, 'Higher final distance requires new approval')
      await page.getByRole('button', { name: `Allow 2.9 km on ${dates[0]}`, exact: true }).click()
      await page.getByRole('button', { name: 'Prepare final review', exact: true }).click()
      const confirm = page.getByRole('button', { name: 'Confirm and create trip', exact: true })
      await confirm.waitFor()
      assert.equal(reviews[1].days[0].max_walking_km, 2.9)
      assert.equal(proposal.multi_day_operations.length, 21)
      for (const date of dates) assert.equal(proposal.multi_day_operations.find(stop => stop.dayDate === date && stop.name.includes('coffee')).startTime, '15:00')
      assert.equal(await page.getByRole('region', { name: 'Confirm new trip' }).locator('ol > li').count(), 21)
      await confirm.click()
      await page.getByText('Trip saved.', { exact: false }).waitFor()
      assert.equal(saved, true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
      assert.deepEqual(errors, [])
      await page.close()
      console.log(`${width}px: Prizren brief transport, 21 fixture stops, 15:00 coffee, search retry, revised distance approval and explicit save passed`)
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
