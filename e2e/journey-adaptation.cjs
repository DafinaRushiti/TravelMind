const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'
const api = process.env.TRAVELMIND_API_URL || 'http://127.0.0.1:3004'
const auth = process.env.LOCAL_SUPABASE_URL
const key = process.env.LOCAL_SUPABASE_ANON_KEY
const admin = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (![base, api, auth].every(value => value && /^(localhost|127\.0\.0\.1)$/.test(new URL(value).hostname)) || !key || !admin) throw new Error('Local development URLs and credentials required')
const client = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
const project = new URL(client.VITE_SUPABASE_URL).hostname.split('.')[0]
const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  let user
  try {
    const signed = await fetch(auth + '/auth/v1/signup', { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `adapt-browser-${randomUUID()}@example.test`, password: `Local-${randomUUID()}!` }) })
    const session = await signed.json(); assert.ok(session.access_token); user = session.user.id
    async function request(url, method = 'GET', body) {
      const response = await fetch(api + url, { method, headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      if (!response.ok) throw new Error(`${url}: ${response.status} ${(await response.text()).slice(0, 500)}`)
      return response.status === 204 ? null : response.json()
    }
    for (const [index, scenario] of ['fatigue', 'closure', 'reduced-time'].entries()) {
      if (process.env.TRAVELMIND_SCENARIO && process.env.TRAVELMIND_SCENARIO !== scenario) continue
      const width = [360, 768, 1440][index]
      const trip = (await request('/api/trips', 'POST', { title: `Journey ${scenario}`, destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2026-09-27', end_date: '2026-09-27' })).trip.id
      let revision = 0
      const day = (await request(`/api/trips/${trip}/days`, 'POST', { date: '2026-09-27', expected_revision: revision++ })).day.id
      const items = []
      // Saved-place fixtures identify real Milan coordinates; live Mapbox supplies all distances.
      for (const [i, stop] of [
        ['Duomo di Milano', '09:00', 9.1919, 45.4641],
        ['Galleria Vittorio Emanuele II', '16:00', 9.19, 45.4655],
        ['Pinacoteca di Brera', '17:30', 9.188, 45.472],
        ['Dinner booking', '19:00', 9.19, 45.469],
      ].entries()) {
        const item = (await request(`/api/trip-days/${day}/items`, 'POST', { title: stop[0], start_time: stop[1], duration_minutes: 60, notes: null, expected_revision: revision++ })).item
        const patched = await fetch(`${auth}/rest/v1/trip_items?id=eq.${item.id}`, { method: 'PATCH', headers: { apikey: admin, Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ place_provider: 'geoapify', external_place_id: `adapt-fixture-${i}`, place_latitude: stop[3], place_longitude: stop[2], place_address: 'Milan, Italy', place_category: i === 3 ? 'catering.restaurant' : 'tourism.sights', place_source: 'openstreetmap', place_retrieved_at: new Date().toISOString() }) })
        assert.ok(patched.ok); items.push(item)
      }
      if (scenario !== 'reduced-time') await request(`/api/trip-items/${items[3].id}/fixed`, 'PUT', { is_fixed: true, expected_revision: revision++ })
      const journeyUrl = `/api/trips/${trip}/days/${day}/journey`
      let journeyRevision = 0
      for (const [action, item] of [['start', items[0]], ['arrive', items[0]], ['visited', items[0]], ['next', items[0]]]) {
        const response = await request(journeyUrl, 'POST', { action, item_id: item.id, expected_revision: journeyRevision, expected_trip_revision: revision })
        journeyRevision = response.journey.revision
      }
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      const errors = []; page.on('pageerror', error => errors.push(error.message))
      await page.route('**/api/**', async route => {
        const url = new URL(route.request().url())
        if (url.hostname.endsWith('mapbox.com')) return route.continue()
        if (url.pathname.endsWith('/image')) return route.fulfill({ json: { image: null } })
        const result = await fetch(api + url.pathname + url.search, { method: route.request().method(), headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: route.request().postData() || undefined })
        return route.fulfill({ status: result.status, contentType: 'application/json', body: await result.text() })
      })
      await page.route('**/auth/v1/**', route => route.fulfill({ json: { user: session.user } }))
      await page.addInitScript(({ project, session }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) + 3600 })), { project, session })
      await page.goto(`${base}/ai-guide?trip=${trip}&day=${day}`)
      await page.getByRole('region', { name: 'Active journey' }).getByRole('heading', { name: items[1].title, exact: true }).waitFor()
      const message = scenario === 'fatigue' ? "I'm tired. Remove Pinacoteca di Brera and shorten Galleria to 30 minutes. Keep my fixed dinner booking." : scenario === 'closure' ? "It's closed. Remove this current stop and keep my fixed dinner booking." : 'We have an hour left. Shorten the remaining plan to fit the next hour, starting now, keeping only one nearby stop if needed.'
      const responsePromise = page.waitForResponse(response => new URL(response.url()).pathname === '/api/ai/day-revision/proposals' && response.request().method() === 'POST', { timeout: 90000 })
      const now = minutes(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()))
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).press('Enter')
      const response = await responsePromise
      const result = await response.json(); assert.equal(response.status(), 201, `${scenario}: ${JSON.stringify(result)}`)
      const proposal = result.proposal
      assert.equal(proposal.route_scope, 'remaining')
      assert.ok(proposal.route && proposal.route.distanceMeters > 0, 'Live Mapbox remaining route')
      assert.ok(proposal.changes.length > 0)
      assert.deepEqual(proposal.items[0], { item_id: items[0].id, name: items[0].title, start_time: '09:00', duration_minutes: 60 })
      if (scenario !== 'reduced-time') assert.ok(proposal.items.some(stop => stop.item_id === items[3].id && stop.start_time === '19:00' && stop.duration_minutes === 60))
      if (scenario === 'closure') assert.ok(!proposal.items.some(stop => stop.item_id === items[1].id))
      if (scenario === 'fatigue') assert.ok(!proposal.items.some(stop => stop.item_id === items[2].id))
      if (scenario === 'reduced-time') for (const stop of proposal.items.slice(1)) assert.ok(minutes(stop.start_time) >= now && minutes(stop.start_time) + stop.duration_minutes <= now + 61, `Remaining visits fit the next hour from ${now}: ${JSON.stringify(proposal.items)}`)
      const before = await request(`/api/trips/${trip}/itinerary`)
      assert.equal(before.trip.revision, revision, 'Preview did not mutate itinerary')
      const preview = page.getByRole('region', { name: 'AI day change preview' })
      await preview.getByRole('button', { name: 'Confirm exact changes' }).waitFor()
      fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
      await page.screenshot({ path: path.join(__dirname, '.artifacts', `journey-adaptation-${width}.png`), fullPage: true })
      const overflow = await page.evaluate(() => [...document.querySelectorAll('*')].filter(element => element.scrollWidth > innerWidth + 1).map(element => ({ tag: element.tagName, className: element.className, width: element.getBoundingClientRect().width, scroll: element.scrollWidth, overflow: getComputedStyle(element).overflowX })).slice(0, 12))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), JSON.stringify(overflow))
      await preview.getByRole('button', { name: 'Confirm exact changes' }).click()
      await page.getByRole('button', { name: 'Resume updated journey' }).waitFor()
      const after = await request(`/api/trips/${trip}/itinerary`)
      assert.equal(after.trip.revision, revision + 1)
      assert.deepEqual(after.days[0].items.map(stop => stop.id), proposal.items.map(stop => stop.item_id))
      assert.equal((await request(journeyUrl)).journey.progress[items[0].id], 'visited')
      assert.equal((await request(`/api/ai/day-revision/proposals/${proposal.id}/apply`, 'POST')).proposal.status, 'applied', 'Retry is idempotent')
      await page.getByRole('button', { name: 'Resume updated journey' }).click()
      await page.reload()
      await page.getByRole('region', { name: 'Active journey' }).getByText('1/' + proposal.items.length + ' complete', { exact: true }).waitFor()
      assert.deepEqual(errors, [])
      console.log(`${width}px ${scenario}: live AI/Mapbox, exact preview, fixed/visited protection, confirmation, retry and refresh passed`)
      await page.close()
    }
  } finally {
    await browser.close()
    if (user) await fetch(`${auth}/auth/v1/admin/users/${user}`, { method: 'DELETE', headers: { apikey: admin, Authorization: 'Bearer ' + admin } })
  }
}
run().catch(error => { console.error(error.stack); process.exitCode = 1 })
