const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const id = '00000000-0000-4000-8000-000000000001'
const tripId = '00000000-0000-4000-8000-000000000002'
const kinds = ['new-trip', 'saved-plan', 'day-revision']
function proposal(kind, applied) {
  const shared = { id, status: applied ? 'applied' : 'pending', trip_id: applied || kind !== 'new-trip' ? tripId : null, expires_at: '2099-01-01' }
  if (kind === 'new-trip') return { ...shared, title: 'Barcelona trip', destination_name: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', operations: [], multi_day_operations: ['2028-02-28', '2028-02-29', '2028-03-01'].flatMap(dayDate => Array.from({ length: 8 }, (_, index) => ({ dayDate, placeId: `place-${index}`, name: `Fixture stop ${index + 1}`, startTime: `${String(index + 8).padStart(2, '0')}:00`, durationMinutes: 30 }))), schedule_reviews: [{ day_date: '2028-02-28', note: 'Walking unavailable; check travel time.', totalWalkingMeters: null, totalWalkingMinutes: null }] }
  if (kind === 'day-revision') return { ...shared, day_id: 'day-1', items: [{ item_id: 'stop-1', name: 'Fixture museum', start_time: '10:00', duration_minutes: 60 }], removed: ['Fixture park'], fixed_changes: ['Fixture booking'], schedule_review: { note: 'Check opening hours.' } }
  const visits = [{ item_id: 'existing', place_id: 'museum', name: 'Fixture museum', start_time: '09:00', duration_minutes: 60 }, { item_id: null, place_id: 'cafe', name: 'Fixture cafe', start_time: '11:00', duration_minutes: 45 }]
  return { ...shared, days: [{ day_id: 'day-1', day_date: '2028-02-28', items: [visits[1]], full_schedule: visits, retained_stop_count: 1, schedule_review: { note: 'Check opening hours.' } }] }
}
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const results = []
  try {
    for (const kind of kinds) for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(10000)
      const calls = []; const errors = []; let applied = false; let checks = 0
      const trip = { id: tripId, title: 'Barcelona trip', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2028-02-28', end_date: '2028-03-01', revision: 1 }
      const endpoint = kind === 'saved-plan' ? `/api/ai/itinerary/day-proposals/${id}` : `/api/ai/${kind}/proposals/${id}`
      const label = kind === 'new-trip' ? 'Check new trip status' : kind === 'saved-plan' ? 'Check added stops status' : 'Check day revision status'
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(({ project, id, kind }) => { localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'recovery-user' } })); if (!sessionStorage.getItem('recovery-fixture-initialized')) { sessionStorage.setItem(`travelmind-proposal:recovery-user:${kind}`, JSON.stringify({ id, kind })); sessionStorage.setItem('recovery-fixture-initialized', 'yes') } }, { project, id, kind })
      await page.route('**/*', route => {
        const url = new URL(route.request().url()); const method = route.request().method()
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'recovery-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        calls.push({ path: url.pathname, method })
        if (url.pathname === `${endpoint}/apply`) { applied = true; return route.fulfill({ status: 502, json: { error: { message: 'Connection lost after saving.' } } }) }
        if (url.pathname === endpoint) {
          checks++
          if (checks === 1) return route.fulfill({ status: 503, json: { error: { message: 'Status temporarily unavailable.' } } })
          return route.fulfill({ json: { proposal: proposal(kind, applied) } })
        }
        let json = { journey: null, origin: null, route: null, favorites: [], hasMore: false }
        if (url.pathname === '/api/trips') json = { trips: [trip], hasMore: false }
        if (url.pathname === `/api/trips/${tripId}`) json = { trip }
        if (url.pathname.endsWith('/itinerary')) json = { trip, days: [{ id: 'day-1', day_number: 1, date: '2028-02-28', items: [] }] }
        return route.fulfill({ json })
      })
      await page.goto(`${base}/ai-guide?trip=${tripId}&view=guide`)
      const recovery = page.getByRole('region', { name: 'Unfinished save to check' })
      await recovery.getByRole('button', { name: label }).click()
      await recovery.getByRole('alert').waitFor()
      assert.equal(await recovery.getByRole('button', { name: 'Confirm this exact proposal' }).count(), 0)
      await recovery.getByRole('button', { name: label }).click()
      await recovery.getByRole('button', { name: 'Review plan' }).waitFor()
      const recoveryHeight = (await recovery.boundingBox()).height
      assert.ok(recoveryHeight < 380, `Initial recovery stays compact (${recoveryHeight}px at ${width}px)`)
      assert.equal(await recovery.locator('ol').count(), 0, 'No long list before review')
      await recovery.getByRole('button', { name: 'Review plan' }).click()
      assert.equal(await recovery.locator('details[open]').count(), 0)
      await recovery.locator('summary').first().click()
      if (kind === 'saved-plan') await recovery.getByText(/existing stop/).waitFor()
      if (kind === 'day-revision') await recovery.getByText('Will remove: Fixture park').waitFor()
      assert.equal(calls.filter(call => call.method !== 'GET').length, 0)
      await recovery.getByRole('button', { name: 'Confirm this exact proposal' }).click()
      await recovery.getByText(/save result is uncertain/).waitFor()
      assert.ok(await recovery.getByRole('button', { name: 'Confirm this exact proposal' }).isDisabled())
      assert.ok(await recovery.getByRole('button', { name: 'Dismiss' }).isDisabled())
      assert.ok(await page.getByRole('textbox', { name: 'Ask AI Guide' }).isDisabled(), 'Check uncertain recovery before creating another chat proposal')
      await recovery.getByRole('button', { name: 'Check save status' }).click()
      await recovery.getByRole('link', { name: 'Open trip' }).waitFor()
      assert.ok((await recovery.getByRole('link', { name: 'Open trip' }).getAttribute('href')).endsWith('&view=plan'))
      if (kind !== 'new-trip') assert.ok((await recovery.getByRole('link', { name: 'Open trip' }).getAttribute('href')).includes('&day=day-1'))
      await page.reload()
      await recovery.getByRole('button', { name: label }).click()
      await recovery.getByRole('link', { name: 'Open trip' }).waitFor()
      assert.equal(await recovery.getByRole('button', { name: 'Confirm this exact proposal' }).count(), 0)
      await recovery.getByRole('button', { name: 'Dismiss' }).click()
      await recovery.waitFor({ state: 'hidden' })
      assert.equal(calls.filter(call => call.method !== 'GET').length, 1, 'Only one apply and no trip deletion')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
      assert.deepEqual(errors, [])
      results.push({ kind, width, passed: true, checks, writes: 1, mockedProviders: true })
      console.log(`PASS T7 ${kind} recovery at ${width}px (mocked API)`)
      await page.close()
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/proposal-recovery-report.json'), JSON.stringify({ checkedAt: new Date().toISOString(), realAi: false, results }, null, 2))
}
run().catch(error => { console.error(error); process.exitCode = 1 })
