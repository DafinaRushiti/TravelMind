const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'recovery-trip', title: 'Milan journey', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10', status: 'upcoming', revision: 1 }
const items = ['Duomo', 'Gallery'].map((title, index) => ({ id: `stop-${index + 1}`, title, position: index, start_time: index ? '11:30:00' : '10:00:00', duration_minutes: 60, is_fixed: false, place_latitude: null, place_longitude: null }))
const day = { id: 'recovery-day', date: '2030-05-10', day_number: 1, items }

async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const results = []
  try {
    for (const width of [360, 1440]) {
      let journey = null
      let failRead = true
      let failVisited = true
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const pageErrors = []
      page.on('pageerror', error => pageErrors.push(error.message))
      page.setDefaultTimeout(12000)
      await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'recovery-user' } })), project)
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'recovery-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (url.pathname.startsWith('/api/')) {
          if (url.pathname === '/api/trips') return route.fulfill({ json: { trips: [trip], hasMore: false } })
          if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days: [day] } })
          if (url.pathname.endsWith('/journey')) {
            if (route.request().method() === 'GET') {
              if (failRead) return route.fulfill({ status: 502, json: { error: { code: 'JOURNEY_UNAVAILABLE', message: 'Journey progress could not load.', requestId: 'fixture' } } })
              return route.fulfill({ json: { journey, itineraryChanged: false } })
            }
            const action = route.request().postDataJSON().action
            if (action === 'visited' && failVisited) { failVisited = false; return route.fulfill({ status: 502, json: { error: { code: 'JOURNEY_UNAVAILABLE', message: 'Journey update failed. Try again.', requestId: 'fixture' } } }) }
            if (action === 'start') journey = { day_id: day.id, current_item_id: items[0].id, progress: {}, revision: 1, itinerary_revision: 1 }
            else if (action === 'arrive') journey = { ...journey, progress: { ...journey.progress, [journey.current_item_id]: 'arrived' }, revision: journey.revision + 1 }
            else if (action === 'visited' || action === 'skip') journey = { ...journey, progress: { ...journey.progress, [journey.current_item_id]: action === 'visited' ? 'visited' : 'skipped' }, revision: journey.revision + 1 }
            else if (action === 'next') journey = { ...journey, current_item_id: journey.current_item_id === items[0].id ? items[1].id : null, revision: journey.revision + 1 }
            return route.fulfill({ json: { journey } })
          }
          if (url.pathname.endsWith('/route')) return route.fulfill({ json: { route: null } })
          if (url.pathname.endsWith('/image')) return route.fulfill({ json: { image: null } })
          return route.fulfill({ json: {} })
        }
        return url.origin === base ? route.continue() : route.abort()
      })
      try {
        await page.goto(`${base}/ai-guide?trip=${trip.id}&day=${day.id}`)
        const panel = page.getByRole('region', { name: 'Active journey' })
        await panel.getByRole('alert').first().waitFor()
        failRead = false
        await panel.getByRole('button', { name: 'Try again' }).click()
        await panel.getByRole('button', { name: 'Start Journey' }).click()
        await panel.getByRole('heading', { name: 'Duomo' }).waitFor()
        await panel.getByRole('button', { name: /Confirm arrival/ }).click()
        await panel.getByRole('button', { name: 'Mark visited' }).click()
        await panel.getByText('Journey update failed. Try again.').waitFor()
        await panel.getByRole('button', { name: 'Mark visited' }).click()
        await panel.getByRole('button', { name: 'Next stop' }).waitFor()
        await page.reload()
        await panel.getByRole('button', { name: 'Next stop' }).click()
        await panel.getByRole('heading', { name: 'Gallery' }).waitFor()
        await panel.getByText('Stop options').click()
        await panel.getByRole('button', { name: 'Skip stop' }).click()
        await panel.getByRole('button', { name: 'Next stop' }).click()
        await panel.getByText('Day complete', { exact: true }).waitFor()
        await page.reload()
        await panel.getByText('Day complete', { exact: true }).waitFor()
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        assert.deepEqual(pageErrors, [])
        results.push({ width, passed: true, visited: journey.progress[items[0].id], skipped: journey.progress[items[1].id] })
      } catch (error) { results.push({ width, passed: false, error: error.message.split('\n')[0], page: page.url(), visibleText: (await page.locator('body').innerText()).slice(0, 1000) }) }
      await page.close()
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/journey-recovery-report.json'), JSON.stringify({ mockedAuthAndApi: true, results }, null, 2))
  console.log(JSON.stringify(results))
  assert.equal(results.filter(result => !result.passed).length, 0)
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
