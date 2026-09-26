const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

const base = 'http://127.0.0.1:5174'
const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'workspace-trip', title: 'Barcelona trip', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2030-05-10', end_date: '2030-05-10', status: 'upcoming', revision: 0 }
const day = { id: 'workspace-day', date: '2030-05-10', day_number: 1, items: [{ id: 'cathedral', title: 'Barcelona Cathedral', position: 0, start_time: '10:00:00', duration_minutes: 60, notes: null, is_fixed: false, place_provider: 'geoapify', external_place_id: 'cathedral-place', place_address: 'Barcelona, Spain', place_latitude: 41.3839, place_longitude: 2.1763 }] }

async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/api/')) {
          if (url.pathname === '/api/trips') return route.fulfill({ json: { trips: [trip], hasMore: false } })
          if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days: [day] } })
          if (url.pathname.endsWith('/journey')) return route.fulfill({ json: { journey: null, itineraryChanged: false } })
          if (url.pathname.endsWith('/route')) return route.fulfill({ json: { route: null } })
          if (url.pathname.endsWith('/image')) return route.fulfill({ json: { image: null } })
          if (url.pathname === '/api/favorites') return route.fulfill({ json: { favorites: [], hasMore: false } })
          if (url.pathname === '/api/profile') return route.fulfill({ json: { profile: { full_name: 'Workspace Tester' } } })
          return route.fulfill({ json: {} })
        }
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'workspace-user' } } })
        if (url.hostname === 'api.mapbox.com' && url.pathname.includes('/styles/')) return route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ status: 200, json: {} })
        if (url.origin === base) return route.continue()
        return route.abort()
      })
      await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'workspace-user', email: 'workspace@example.test' } })), { project })
      await page.goto(`${base}/ai-guide?trip=${trip.id}&day=${day.id}`)
      await page.getByRole('heading', { name: 'Barcelona trip' }).waitFor()
      await page.getByRole('button', { name: 'plan', exact: true }).click()
      await page.getByRole('region', { name: 'Trip itinerary' }).waitFor()
      await page.getByText('Add or edit stops').click()
      await page.getByRole('textbox', { name: 'Title' }).fill('Keep this museum draft')
      await page.getByRole('button', { name: 'map', exact: true }).click()
      await page.getByRole('region', { name: 'Day map' }).waitFor()
      await page.getByRole('button', { name: 'guide', exact: true }).click()
      await page.getByRole('region', { name: 'AI Guide conversation' }).waitFor()
      await page.getByRole('button', { name: 'plan', exact: true }).click()
      assert.equal(await page.getByRole('textbox', { name: 'Title' }).inputValue(), 'Keep this museum draft')
      assert.equal(await page.getByRole('link', { name: 'Open trip' }).count(), 0)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
      assert.equal(overflow, false, `${width}px horizontal overflow`)
      assert.deepEqual(errors, [], `${width}px page errors`)
      console.log(`${width}px: Guide/Plan/Map, manual draft persistence, and width passed`)
      await page.close()
    }
  } finally { await browser.close() }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
