const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const { cascadeItemTimes } = require('../server/dist/services/item-edit-schedule-service')
async function run() {
 const browser = await chromium.launch({ channel: 'msedge', headless: true })
 try {
  for (const width of [360, 768, 1440]) {
   const page = await browser.newPage({ viewport: { width, height: 900 } })
   page.on('pageerror', error => console.error('Browser error: ' + error.message))
   let revision = 1, saves = 0
   let stops = [{ id: 'first', title: 'Fixture Cafe', position: 0, start_time: '08:00', duration_minutes: 77, is_fixed: false, place_latitude: null, place_longitude: null, external_place_id: null, place_provider: null }, { id: 'second', title: 'Fixture Sight', position: 1, start_time: '09:00', duration_minutes: 30, is_fixed: false, place_latitude: null, place_longitude: null, external_place_id: null, place_provider: null }]
   await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'fixture-user' } })), { project })
   page.on('dialog', dialog => { throw new Error('Automatic schedule shifting must not open a confirmation dialog') })
   await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'fixture-user' } } })
    if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
    const trip = { id: 'schedule-trip', title: 'Schedule fixture', destination_name: 'Vlore', destination_country: 'Albania', destination_timezone: 'Europe/Tirane', start_date: '2026-11-01', end_date: '2026-11-01', status: 'draft', revision }
    let json = {}
    if (url.pathname.endsWith('/schedule')) {
     const body = route.request().postDataJSON()
     assert.equal(body.expected_revision, revision)
     stops = cascadeItemTimes(stops, 'first', body.start_time, body.duration_minutes, [480])
     saves++; revision++; json = { item: stops[0] }
    } else if (url.pathname.endsWith('/itinerary')) json = { trip, days: [{ id: 'schedule-day', date: '2026-11-01', day_number: 1, items: stops }] }
    else if (url.pathname.endsWith('/journey')) json = { journey: null }
    else if (url.pathname.endsWith('/origin')) json = { origin: null }
    else if (url.pathname.endsWith('/route')) json = { route: null }
    else if (url.pathname.endsWith('/trips')) json = { trips: [trip], hasMore: false }
    else if (url.pathname.includes('/favorites')) json = { favorites: [], hasMore: false }
    return route.fulfill({ json })
   })
   await page.goto(base + '/ai-guide?trip=schedule-trip&day=schedule-day&view=plan')
   await page.getByText('Fixture Cafe', { exact: true }).first().click()
   await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
   assert.equal(await page.getByLabel('Duration (hours)', { exact: true }).inputValue(), '1')
   assert.equal(await page.getByLabel('Duration (minutes)', { exact: true }).inputValue(), '17')
   await page.getByLabel('Local start time', { exact: true }).fill('09:00')
   await page.getByLabel('Duration (minutes)', { exact: true }).fill('10')
   await page.getByRole('button', { name: 'Save activity', exact: true }).click()
   await page.getByText(/10:18.*30 min/).waitFor()
   assert.equal(saves, 1)
   assert.deepEqual(stops.map(stop => stop.id), ['first', 'second'])
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
   await page.close()
   console.log('PASS: one-click hours/minutes edit and cascading schedule at width ' + width)
  }
 } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
