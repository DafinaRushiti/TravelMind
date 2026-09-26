const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

// Browser layout fixture; no real accounts or provider requests.
async function run() {
  const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
  const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
  const base = 'http://127.0.0.1:5174'
  const artifacts = path.join(__dirname, '.artifacts')
  fs.mkdirSync(artifacts, { recursive: true })
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const trip = { id: 'home-trip', title: 'A weekend of architecture', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2030-05-10', end_date: '2030-05-12', status: 'upcoming', revision: 0 }
  const favorites = ['Sagrada Familia', 'Gothic Quarter', 'Barceloneta'].map((name, i) => ({ id: `favorite-${i}`, external_place_id: `place-${i}`, name, address: 'Barcelona, Spain' }))
  const files = ['sagrada-familia-sample.png', 'gothic-quarter-sample.png', 'barceloneta-sample.png']
  let state = 'populated'
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.pathname.startsWith('/api/')) {
        const destination = { id: 'milan', name: 'Milan', country: 'Italy', timezone: 'Europe/Rome', latitude: 45.46, longitude: 9.19, provider: 'Mapbox' }
        const date = '2030-05-10'
        const place = { id: 'duomo', name: 'Duomo', address: 'Milan, Italy', latitude: 45.46, longitude: 9.19, category: 'tourism.sights', attribution: 'Fixture' }
        if (url.pathname === '/api/ai/planning-context') return route.fulfill({ json: { context: { destination: 'Milan', start_date: date, end_date: date, selected_day: date, interests: ['architecture'], pace: 'relaxed', commitments: [] }, questions: [] } })
        if (url.pathname === '/api/destinations/search') return route.fulfill({ json: { destinations: [destination] } })
        if (url.pathname === '/api/destinations/trip-preview') return route.fulfill({ json: { destination, days: [{ date, day_number: 1 }], saved: false } })
        if (url.pathname === '/api/ai/new-trip/select-places') return route.fulfill({ json: { places: [place], days: [{ date, place_ids: [place.id] }] } })
        if (url.pathname === '/api/ai/new-trip/day-preview') return route.fulfill({ json: { preview: { destination, day_date: date, saved: false, route_unavailable: false, route: { geometry: { type: 'LineString', coordinates: [[9.19,45.46],[9.2,45.47]] }, distanceMeters: 1000, durationSeconds: 600 }, items: [{ ...place, place_id: place.id, start_time: '10:00', duration_minutes: 60, duration_is_suggestion: true }] } } })
        if (url.pathname.endsWith('/route')) return route.fulfill({ json: { route: { distanceMeters: 1000, durationSeconds: 600, geometry: { type: 'LineString', coordinates: [[2.17,41.39],[2.17,41.41]] } } } })
        if (url.pathname === '/api/profile') return route.fulfill({ json: { profile: { full_name: 'Navigation Tester' } } })
        if (state === 'failed') return route.fulfill({ status: 503, json: { error: { message: 'Fixture unavailable' } } })
        if (url.pathname === '/api/trips') return route.fulfill({ json: { trips: state === 'empty' ? [] : [trip, { ...trip, id: 'napoli-trip', destination_name: 'Napoli', title: 'Napoli getaway' }], hasMore: false } })
        if (url.pathname === '/api/favorites') return route.fulfill({ json: { favorites: state === 'empty' ? [] : favorites, hasMore: false } })
        if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days: [{ id: 'home-day', date: trip.start_date, day_number: 1, items: favorites.map((p, i) => ({ id: p.id, external_place_id: p.external_place_id, title: p.name, start_time: `${10 + i * 2}:00`, duration_minutes: 60, place_address: p.address, place_latitude: 41.39 + i * 0.01, place_longitude: 2.17 })) }] } })
        if (url.pathname.endsWith('/image')) { const i = Number(url.pathname.match(/place-(\d)/)?.[1] ?? 0); return route.fulfill({ json: { image: { url: `${base}/images/${files[i]}`, alt: 'Layout fixture photo', credit: 'Fixture', creditUrl: 'https://example.test', sourceUrl: 'https://example.test', label: 'Fixture image for layout review' } } }) }
        return route.fulfill({ json: {} })
      }
      if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'home-fixture' } } })
      if (url.hostname.endsWith('mapbox.com') && (url.pathname.includes('/map-sessions/') || url.pathname.includes('/events/'))) return route.fulfill({ status: 200, json: {} })
      if (url.hostname === 'api.mapbox.com' && url.pathname.includes('/styles/')) return route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
      if (url.origin === base) return route.continue()
      return route.abort()
    })
    await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'home-fixture', email: 'home@example.test' } })), { project })
    await page.setViewportSize({ width: 1440, height: 900 })
    let documents = 0
    page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++ })
    page.on('pageerror', error => console.log('PAGE ERROR:', error.stack))
    await page.goto(base)
    await page.getByLabel('Switch trip').waitFor()
    await page.locator('.mapboxgl-canvas').waitFor()
    await page.getByRole('button', { name: 'Select Sagrada Familia on map', exact: true }).click()
    await page.locator('.mapboxgl-popup').getByRole('heading', { name: 'Sagrada Familia' }).waitFor()
    await page.locator('.mapboxgl-popup img').waitFor()
    console.log('Home marker opens name and photo inside map')
    await page.getByLabel('Switch trip').selectOption('napoli-trip')
    await page.getByLabel('Switch trip').selectOption('home-trip')
    const sequence = ['Plan with AI', 'My Trips', 'Explore', 'Settings', 'Home', 'Explore', 'My Trips', 'Home']
    for (const label of sequence) {
      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: label, exact: true }).click()
      await page.waitForTimeout(400)
      console.log('Navigated:', label, 'main text:', (await page.locator('main').innerText()).slice(0, 65))
      if (errors.length) break
    }
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Plan with AI', exact: true }).click()
    await page.locator('textarea').fill('Milan, May 10 2030, relaxed architecture trip')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByText(/I drafted 1 day using 1 verified places/).waitFor()
    await page.getByRole('button', { name: 'map', exact: true }).click()
    await page.locator('.mapboxgl-canvas').waitFor()
    await page.getByRole('button', { name: 'plan', exact: true }).click()
    await page.getByRole('button', { name: 'guide', exact: true }).click()
    assert.ok(await page.getByText(/I drafted 1 day using 1 verified places/).isVisible())
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Home', exact: true }).click()
    await page.goBack()
    await page.locator('textarea').waitFor()
    await page.goForward()
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor()
    console.log('AI generated-plan, Map/Plan/Guide, and browser history transitions okay')
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Explore', exact: true }).click()
    await page.getByRole('link', { name: 'Saved Places', exact: true }).click()
    await page.getByRole('heading', { name: 'Places worth keeping' }).waitFor()
    await page.setViewportSize({ width: 360, height: 850 })
    for (const label of ['Home', 'Plan with AI', 'My Trips', 'Explore', 'Settings', 'Home']) {
      await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: label, exact: true }).click()
      await page.waitForTimeout(200)
      assert.ok((await page.locator('main').innerText()).trim().length > 0)
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
      await page.evaluate(() => scrollTo(0, 0))
    }
    console.log('Saved Places and mobile drawer navigation okay')
    console.log('Document navigations:', documents)
    assert.deepEqual(errors, [])
    assert.equal(documents, 1)
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })