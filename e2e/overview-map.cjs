const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const overviewOnly = process.argv.includes('--overview-only')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
async function run() {
 const browser = await chromium.launch({ channel: 'msedge', headless: true })
 const results = []
 try {
  for (const width of [360, 768, 1440]) {
   const page = await browser.newPage({ viewport: { width, height: 950 } })
   const errors = [], writes = []
   let failDayTwo = true
   page.on('pageerror', error => errors.push(error.message))
   const trip = { id: 'overview-trip', title: 'Milan fixture', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2026-11-01', end_date: '2026-11-03', revision: 1, status: 'active' }
   const days = [1, 2, 3].map(number => ({ id: 'day-' + number, day_number: number, date: '2026-11-0' + number, items: number === 3 ? [] : (number === 1 && overviewOnly ? ['Museum', 'Cafe', 'Park', 'Square', 'Gallery', 'Market', 'Church'] : ['Museum', 'Cafe']).map((title, index) => ({ id: `day-${number}-${index}`, title: `${title} ${number}`, position: index, start_time: index ? '10:00' : '08:00', duration_minutes: 60, notes: null, is_fixed: false, place_latitude: 45.46 + number * .01 + index * .01, place_longitude: 9.19 + index * .01, external_place_id: `fixture-${number}-${index}`, place_provider: 'geoapify' })) }))
   await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'overview-user' } })), project)
   await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'overview-user' } } })
    if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
    if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
    if (route.request().method() !== 'GET') writes.push(url.pathname)
    if (url.pathname.endsWith('/trips')) return route.fulfill({ json: { trips: [trip], hasMore: false } })
    if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days } })
    if (url.pathname.endsWith('/origin')) return route.fulfill({ json: { origin: null } })
    if (url.pathname.endsWith('/image')) return route.fulfill({ json: { image: null } })
    if (url.pathname.endsWith('/journey')) return route.fulfill({ json: { journey: url.pathname.includes('day-1') ? { day_id: 'day-1', current_item_id: 'day-1-1', progress: { 'day-1-0': 'visited' }, revision: 1, itinerary_revision: 1 } : null, itineraryChanged: false } })
    if (url.pathname.endsWith('/route')) {
     const day = days.find(day => url.pathname.includes('/' + day.id + '/'))
     if (day?.day_number === 2 && failDayTwo) return route.fulfill({ status: 503, json: { error: { message: 'Fixture route outage' } } })
     return route.fulfill({ json: { route: day?.items.length ? { distanceMeters: day.day_number * 1200, durationSeconds: day.day_number * 1080, legs: [{ distanceMeters: day.day_number * 1200, durationSeconds: day.day_number * 1080 }], stopIds: day.items.map(stop => stop.id), provider: 'Mapbox', geometry: { type: 'LineString', coordinates: day.items.map(stop => [stop.place_longitude, stop.place_latitude]) } } : null } })
    }
    return route.fulfill({ json: { favorites: [], hasMore: false } })
   })
   await page.goto(base + '/ai-guide?trip=overview-trip&day=day-1&view=plan')
   const list = page.getByRole('region', { name: 'Trip itinerary', exact: true })
   const map = page.getByRole('region', { name: 'Day map', exact: true })
   if (!overviewOnly) {
   await list.getByText('Museum 1', { exact: true }).click()
   await list.getByRole('button', { name: 'Edit', exact: true }).first().click()
   await page.getByLabel('Notes', { exact: true }).fill('Keep this unsaved note')
   await page.getByRole('button', { name: 'Map', exact: true }).click()
   await map.waitFor()
   assert.equal(await list.isVisible(), false)
   const closePopup = map.locator('.mapboxgl-popup-close-button')
   if (await closePopup.isVisible()) await closePopup.click()
   await map.getByRole('button', { name: 'Select Cafe 1 on map', exact: true }).click()
   await page.getByRole('button', { name: 'Plan', exact: true }).click()
   assert.equal(await page.getByLabel('Notes', { exact: true }).inputValue(), 'Keep this unsaved note')
   assert.equal(await page.locator('details[data-stop-id="day-1-1"]').getAttribute('open'), '')
   }
   await list.getByRole('button', { name: 'Overview', exact: true }).click()
   const overview = page.getByRole('region', { name: 'Trip overview', exact: true })
   await overview.getByText(/1.2 km/).waitFor()
   await overview.getByText('Walking route unavailable', { exact: true }).waitFor()
   failDayTwo = false
   await overview.getByRole('button', { name: 'Retry day 2 route', exact: true }).click()
   await overview.getByText(/2.4 km/).waitFor()
   assert.equal(await overview.getByText('0 stops', { exact: true }).count(), 1)
   assert.equal(await page.getByLabel('Day 1 photo strip').count(), 1)
   await overview.getByLabel('3 more stops', { exact: true }).waitFor()
   const firstRow = overview.getByRole('article', { name: 'Day 1 overview' })
   const secondRow = overview.getByRole('article', { name: 'Day 2 overview' })
   const firstBox = await firstRow.boundingBox(), secondBox = await secondRow.boundingBox()
   assert.ok(firstBox.height < 170, 'Overview stays compact')
   assert.ok(secondBox.y >= firstBox.y + firstBox.height, 'Day rows stay in a single column')
   assert.equal(await firstRow.getByRole('button', { name: 'Open day 1' }).getByText('Open day 1', { exact: true }).count(), 0, 'No separate Open day label')

   await overview.getByRole('button', { name: 'Open day 2', exact: true }).click()
   await list.getByRole('button', { name: 'Day 2', exact: true, pressed: true }).waitFor()
   assert.equal(await page.getByLabel('Trip day', { exact: true }).count(), 0, 'Plan uses day tabs instead of a duplicate dropdown')
   await list.getByRole('button', { name: 'Overview', exact: true }).click()
   await overview.getByRole('button', { name: 'Open day 1', exact: true }).click()
   if (!overviewOnly) {
   assert.equal(await page.getByLabel('Notes', { exact: true }).inputValue(), 'Keep this unsaved note')
   await page.getByRole('button', { name: 'Map', exact: true }).click()
   await map.getByRole('heading', { name: 'Cafe 1', exact: true }).waitFor()
   assert.equal(await page.getByLabel('Trip day', { exact: true }).inputValue(), 'day-1')
   }
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
   await page.getByRole('button', { name: 'Plan', exact: true }).click()
   await list.getByText(/Visited/).waitFor()
   assert.equal(writes.length, 0, 'Browsing, overview and view switches must not write journey progress or drafts')
   assert.deepEqual(errors, [])
   if (width >= 1024) assert.equal(await page.getByRole('region', { name: 'AI Guide conversation', exact: true }).isVisible(), true, 'Guide stays visible beside Plan on desktop')
   assert.equal(await page.getByRole('group', { name: 'Day view', exact: true }).count(), 0, 'Keep only the existing Guide/Plan/Map navigation')
   results.push({ width, passed: true, checks: overviewOnly ? 'compact overview, remaining-stop count, routes/retry, empty day, day selection and no writes' : 'overview, routes/retry, empty day, photos, view/day/place selection, unsaved notes, unchanged progress and Guide-first desktop layout' })
   await page.close()
   console.log('PASS: overview and map coordination at width ' + width)
  }
 } finally { fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true }); fs.writeFileSync(path.join(__dirname, overviewOnly ? '.artifacts/overview-compact-report.json' : '.artifacts/overview-map-report.json'), JSON.stringify(results, null, 2)); await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
