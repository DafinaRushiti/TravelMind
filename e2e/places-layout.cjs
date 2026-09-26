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
        if (url.pathname === '/api/places/search') return route.fulfill({ json: { places: favorites.map((place, i) => ({ id: place.external_place_id, name: place.name, address: place.address, category: 'tourism.sights', attribution: 'Geoapify', latitude: 41.39 + i * 0.01, longitude: 2.17 })) } })
        if (state === 'failed') return route.fulfill({ status: 503, json: { error: { message: 'Fixture unavailable' } } })
        if (url.pathname === '/api/trips') return route.fulfill({ json: { trips: state === 'empty' ? [] : [trip], hasMore: false } })
        if (url.pathname === '/api/favorites') return route.fulfill({ json: { favorites: state === 'empty' ? [] : favorites, hasMore: false } })
        if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days: [{ id: 'home-day', date: trip.start_date, day_number: 1, items: favorites.map((p, i) => ({ id: p.id, title: p.name, start_time: `${10 + i * 2}:00`, duration_minutes: 60, place_address: p.address, place_latitude: null, place_longitude: null })) }] } })
        if (url.pathname.endsWith('/image')) { const i = Number(url.pathname.match(/place-(\d)/)[1]); return route.fulfill({ json: { image: { url: `${base}/images/${files[i]}`, alt: 'Layout fixture photo', credit: 'Fixture', creditUrl: 'https://example.test', sourceUrl: 'https://example.test', label: 'Fixture image for layout review' } } }) }
        return route.fulfill({ json: {} })
      }
      if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'home-fixture' } } })
      if (url.origin === base) return route.continue()
      return route.abort()
    })
    await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'home-fixture', email: 'home@example.test' } })), { project })
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (state of ['populated', 'empty', 'failed']) {
        await page.goto(base + '/saved')
        await page.getByRole('heading', { name: 'Places worth keeping' }).waitFor()
        if (state === 'populated') await page.getByRole('heading', { name: 'Sagrada Familia', exact: true }).waitFor()
        if (state === 'empty') await page.getByText('No saved places yet').waitFor()
        if (state === 'failed') await page.getByRole('alert').first().waitFor()
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}/${state}: horizontal overflow`)
        assert.ok(await page.getByRole('link', { name: 'Explore places' }).isVisible())
        if (state === 'populated') {
          await page.getByRole('heading', { name: 'Places worth keeping' }).scrollIntoViewIfNeeded()
          await page.locator('img[alt="Layout fixture photo"]').first().waitFor()
          await page.evaluate(() => scrollTo(0, 0))
          await page.screenshot({ path: path.join(artifacts, `saved-${width}.png`), fullPage: true })
        }
        console.log(`${width}px ${state}: layout okay`)
      }
    }
    for (const width of [360, 768, 1440]) {
      state = 'populated'
      await page.setViewportSize({ width, height: 900 })
      await page.goto(base + '/explore')
      await page.getByRole('heading', { name: 'Find your next favorite place' }).waitFor()
      const searchArea = page.getByRole('button', { name: 'Search this map area' })
      if (await searchArea.isEnabled()) {
        await searchArea.click()
        await page.getByRole('button', { name: /Sagrada Familia Barcelona/ }).waitFor()
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), width + '/explore: overflow')
      await page.screenshot({ path: path.join(artifacts, 'explore-' + width + '.png'), fullPage: true })
      console.log(width + 'px Explore: layout okay')
    }
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
