const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const dates = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05']
const places = Array.from({ length: 14 }, (_, index) => ({ id: `shop-${index}`, name: `Verified shop ${index + 1}`, latitude: 35.69, longitude: 139.69, category: 'commercial.shopping_mall', address: 'Tokyo', provider: 'Geoapify', attribution: 'Fixture' }))
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const results = []
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(15000)
      const previewRequests = []
      await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'guided-user' } })), project)
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'guided-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        let json = {}
        if (url.pathname === '/api/trips') json = { trips: [], hasMore: false }
        else if (url.pathname === '/api/favorites') json = { favorites: [], hasMore: false }
        else if (url.pathname.endsWith('/planning-context')) json = { context: { destination: 'Tokyo, Japan', start_date: dates[0], end_date: dates.at(-1), selected_day: null, interests: ['shopping'], pace: 'relaxed', max_walking_km: 2.5, commitments: [] }, questions: ['Which trip day would you like to plan first?'] }
        else if (url.pathname.endsWith('/destinations/search')) json = { destinations: [{ id: 'tokyo', name: 'Tokyo', country: 'Japan', latitude: 35.69, longitude: 139.69, provider: 'Mapbox' }] }
        else if (url.pathname.endsWith('/trip-preview')) json = { destination: { id: 'tokyo', name: 'Tokyo', country: 'Japan', latitude: 35.69, longitude: 139.69, timezone: 'Asia/Tokyo', provider: 'Mapbox' }, days: dates.map((date, index) => ({ date, day_number: index + 1 })), saved: false }
        else if (url.pathname === '/api/places/discover') json = { places }
        else if (url.pathname.endsWith('/day-preview')) {
          previewRequests.push(route.request().postDataJSON())
          return route.fulfill({ status: 422, json: { error: { code: 'SCHEDULE_TRAVEL_CONFLICT', message: 'These visits do not fit the walking route; split them across days.' } } })
        }
        return route.fulfill({ json })
      })
      try {
        await page.goto(`${base}/ai-guide`)
        await page.getByRole('button', { name: 'Choose with me', exact: true }).click()
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('Tokyo from 1 October to 5 October 2026, less walking and shopping')
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await page.getByRole('group', { name: 'Choose a planning day' }).getByRole('button', { name: /Day 3/ }).click()
        await page.getByRole('button', { name: 'Find places', exact: true }).click()
        const discovery = page.getByRole('region', { name: 'Discover places for this trip' })
        for (let index = 0; index < 14; index++) await discovery.getByRole('button', { name: 'Include in preview' }).first().click()
        await page.getByRole('button', { name: 'Schedule selected places in Plan' }).click()
        await page.getByText('Planning 3 of 14 remaining selected places for this day. The others stay available for your other trip days.').waitFor()
        await page.getByRole('button', { name: 'Suggest day plan' }).click()
        await page.waitForFunction(() => document.querySelector('[role="alert"]') !== null)
        assert.equal(previewRequests.at(-1).place_ids.length, 3)
        assert.equal(previewRequests.at(-1).day_date, dates[2])
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        results.push({ width, passed: true })
      } catch (error) { results.push({ width, passed: false, error: error.message }); console.error(`${width}px: ${error.message.split('\n')[0]}`) }
      await page.close()
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/guided-day-spread-report.json'), JSON.stringify({ mockedProviders: true, results }, null, 2))
  assert.equal(results.filter(result => !result.passed).length, 0)
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
