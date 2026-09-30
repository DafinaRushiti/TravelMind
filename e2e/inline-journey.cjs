const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'inline-trip', title: 'Milan journey', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-11', status: 'active', revision: 1 }
const items = ['Duomo', 'Gallery', 'Cafe'].map((title, index) => ({ id: `stop-${index}`, title, position: index, start_time: `${10 + index}:00:00`, duration_minutes: 45, notes: null, is_fixed: false, place_latitude: null, place_longitude: null, external_place_id: `place-${index}` }))
const day = { id: 'inline-day', date: '2030-05-10', day_number: 1, items }

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const results = []
  try {
    for (const width of [360, 768, 1440]) {
      let journey = null
      let failNext = true
      const actions = []
      const errors = []
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(12000)
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'inline-user' } })), project)
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'inline-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (url.pathname.startsWith('/api/')) {
          if (url.pathname === '/api/trips') return route.fulfill({ json: { trips: [trip], hasMore: false } })
          if (url.pathname.endsWith('/itinerary')) return route.fulfill({ json: { trip, days: [day, { id: 'day-two', date: '2030-05-11', day_number: 2, items: [] }] } })
          if (url.pathname.endsWith('/guide')) {
            const { item_id } = route.request().postDataJSON()
            return route.fulfill({ json: { kind: 'explanation', item_id, name: items.find(item => item.id === item_id).title, explanation: 'Fixture explanation with a matched source.', notice: [], grounded: true, sources: [{ title: 'Venue source', url: 'https://example.com', license: 'Fixture' }] } })
          }
          if (url.pathname.endsWith('/journey')) {
            if (route.request().method() === 'POST') {
              const input = route.request().postDataJSON()
              actions.push(input)
              assert.equal(input.expected_revision, journey?.revision ?? 0)
              if (input.action === 'next' && failNext) { failNext = false; return route.fulfill({ status: 502, json: { error: { code: 'JOURNEY_UNAVAILABLE', message: 'Advance failed.', requestId: 'fixture' } } }) }
              if (input.action === 'start') journey = { day_id: day.id, current_item_id: items[0].id, progress: {}, revision: 1, itinerary_revision: 1 }
              else if (input.action === 'arrive') journey = { ...journey, progress: { ...journey.progress, [journey.current_item_id]: 'arrived' }, revision: journey.revision + 1 }
              else if (input.action === 'visited' || input.action === 'skip') journey = { ...journey, progress: { ...journey.progress, [journey.current_item_id]: input.action === 'visited' ? 'visited' : 'skipped' }, revision: journey.revision + 1 }
              else if (input.action === 'next') journey = { ...journey, current_item_id: items[items.findIndex(item => item.id === journey.current_item_id) + 1]?.id ?? null, revision: journey.revision + 1 }
            }
            return route.fulfill({ json: { journey, itineraryChanged: false } })
          }
          if (url.pathname.endsWith('/route')) return route.fulfill({ json: { route: null } })
          if (url.pathname.endsWith('/origin')) return route.fulfill({ json: { origin: null } })
          if (url.pathname.endsWith('/image')) return route.fulfill({ json: { image: url.pathname.includes('place-2') ? null : { url: base + '/images/barcelona-auth.png', alt: 'Fixture travel inspiration', credit: 'Fixture photographer', sourceUrl: 'https://www.pexels.com', creditUrl: 'https://www.pexels.com', label: 'Destination inspiration, not an exact venue photo' } } })
          if (url.pathname === '/api/favorites') return route.fulfill({ json: { favorites: [], hasMore: false } })
          return route.fulfill({ json: {} })
        }
        return url.origin === base ? route.continue() : route.abort()
      })
      try {
        await page.goto(base + '/trips')
        await page.getByRole('link', { name: /Start journey/ }).click()
        assert.equal(new URL(page.url()).searchParams.get('view'), 'plan')
        const first = page.locator('[data-stop-id="stop-0"]')
        const second = page.locator('[data-stop-id="stop-1"]')
        const third = page.locator('[data-stop-id="stop-2"]')
        await first.getByRole('button', { name: /Confirm arrival/ }).waitFor()
        assert.equal(await page.getByRole('region', { name: 'Active journey' }).count(), 0)
        await second.locator(':scope > summary').click()
        const thumb = await second.locator('summary img').boundingBox()
        assert.ok(thumb && thumb.width <= 48 && thumb.height <= 48)
        assert.equal(await second.locator(':scope > div img').count(), 0, 'Expanded Plan has no large image')
        await second.getByRole('button', { name: 'Explain this place' }).click()
        await page.getByRole('heading', { name: 'About Gallery' }).waitFor()
        await page.getByText('Asking about Gallery', { exact: true }).waitFor()
        assert.equal(await page.getByRole('region', { name: 'Active journey' }).count(), 0, 'Guide does not duplicate Plan journey controls')
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('Tell me more about this place')
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await page.getByRole('heading', { name: 'About Gallery' }).nth(1).waitFor()
        assert.equal(new URL(page.url()).searchParams.get('view'), 'guide')
        await page.getByRole('button', { name: 'Plan', exact: true }).click()
        assert.deepEqual(actions.map(action => action.action), ['start'])
        assert.equal(new URL(page.url()).searchParams.get('view'), 'plan')
        await first.locator(':scope > summary').click()
        await first.getByRole('button', { name: /Confirm arrival/ }).click()
        await first.getByRole('button', { name: 'Mark visited' }).click()
        await page.getByText(/Your completion was saved/).waitFor()
        await page.reload()
        await first.getByRole('button', { name: 'Next stop' }).click()
        await second.getByRole('button', { name: /Confirm arrival/ }).waitFor()
        assert.equal(await first.getAttribute('open'), null)
        assert.equal(await second.getAttribute('open'), '')
        await page.goto(base + '/trips')
        await page.getByRole('link', { name: /Continue journey/ }).click()
        assert.equal(new URL(page.url()).searchParams.get('view'), 'plan')
        await second.getByRole('button', { name: /Confirm arrival/ }).waitFor()
        await second.getByRole('button', { name: 'Skip stop' }).click()
        await third.getByRole('button', { name: /Confirm arrival/ }).waitFor()
        await third.getByRole('button', { name: /Confirm arrival/ }).click()
        await third.getByRole('button', { name: 'Finish day' }).click()
        await page.getByText('3 of 3 complete · Day complete', { exact: true }).waitFor()
        await page.reload()
        await page.getByText('3 of 3 complete · Day complete', { exact: true }).waitFor()
        await first.locator(':scope > summary').click()
        await first.getByText('Place details and editing').click()
        await first.getByRole('button', { name: 'Remove Duomo' }).waitFor()
        await first.locator(':scope > summary').focus()
        await page.keyboard.press('Enter')
        assert.equal(await first.getAttribute('open'), null)
        await page.keyboard.press('Enter')
        await first.getByRole('button', { name: 'Explain this place' }).click()
        await page.getByRole('heading', { name: 'About Duomo' }).waitFor()
        await page.getByRole('button', { name: 'Plan', exact: true }).click()
        assert.equal(actions.filter(action => action.action === 'start').length, 1)
        assert.equal(actions.filter(action => action.action === 'visited').length, 2)
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        assert.deepEqual(errors, [])
        fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
        await page.screenshot({ path: path.join(__dirname, `.artifacts/inline-journey-${width}.png`) })
        results.push({ width, passed: true, actions: actions.map(action => action.action) })
      } catch (error) { results.push({ width, passed: false, error: error.message, body: (await page.locator('body').innerText()).slice(-2000), url: page.url() }) }
      await page.close()
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/inline-journey-report.json'), JSON.stringify({ mockedAuthAndApi: true, results }, null, 2))
  console.log(JSON.stringify(results))
  assert.equal(results.filter(result => !result.passed).length, 0)
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
