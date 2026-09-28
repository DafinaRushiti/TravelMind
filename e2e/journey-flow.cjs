const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'
const api = process.env.TRAVELMIND_API_URL || 'http://127.0.0.1:3002'
if (![base, api].every(value => /^(localhost|127\.0\.0\.1)$/.test(new URL(value).hostname))) throw new Error('Local only')
const auth = process.env.LOCAL_SUPABASE_URL
const key = process.env.LOCAL_SUPABASE_ANON_KEY
const admin = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!auth || !key || !admin || !new URL(auth).hostname.match(/^(127\.0\.0\.1|localhost)$/)) throw new Error('Local only')
async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  let user
  try {
    const email = `journey-browser-${randomUUID()}@example.test`
    const password = `Local-${randomUUID()}!`
    const signed = await fetch(auth + '/auth/v1/signup', { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
    const session = await signed.json(); assert.ok(session.access_token); user = session.user.id
    async function request(url, method = 'GET', body) {
      const response = await fetch(api + url, { method, headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      if (!response.ok) throw new Error(`${url}: ${response.status} ${await response.text()}`)
      return response.status === 204 ? null : response.json()
    }
    const created = await request('/api/trips', 'POST', { title: 'Journey browser fixture', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-11' })
    const trip = created.trip.id
    let revision = 0
    const days = []
    for (const date of ['2030-05-10', '2030-05-11']) {
      const day = (await request(`/api/trips/${trip}/days`, 'POST', { date, expected_revision: revision++ })).day.id
      days.push(day)
      for (const title of ['Duomo di Milano', 'Flexible gallery stop']) {
        const item = (await request(`/api/trip-days/${day}/items`, 'POST', { title, start_time: '10:00', duration_minutes: 60, notes: null, expected_revision: revision++ })).item
        if (title.startsWith('Duomo')) {
          const patch = await fetch(`${auth}/rest/v1/trip_items?id=eq.${item.id}`, { method: 'PATCH', headers: { apikey: admin, Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ place_provider: 'geoapify', external_place_id: 'journey-layout-fixture', place_latitude: 45.4641, place_longitude: 9.1919, place_source: 'openstreetmap', place_retrieved_at: new Date().toISOString(), place_address: 'Milan, Italy' }) })
          assert.ok(patch.ok)
        }
      }
    }
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/api/places/journey-layout-fixture/image', route => route.fulfill({ json: { image: { url: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="320" height="120"%3E%3Crect width="320" height="120" fill="%23075b60"/%3E%3C/svg%3E', alt: 'Travel inspiration for Milan', credit: 'Test fixture', sourceUrl: 'https://www.pexels.com/photo/1/', creditUrl: 'https://www.pexels.com/@fixture/', label: 'Travel inspiration for Milan' } } }))
    await page.addInitScript(() => { window.__spoken = 0; window.speechSynthesis.speak = () => { window.__spoken++ }; window.speechSynthesis.cancel = () => {} })
    await page.goto(base + '/login')
    await page.getByLabel('Email address').fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(base + '/')
    for (const [index, width] of [360, 1440].entries()) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${base}/ai-guide?trip=${trip}&day=${days[index]}`)
      await page.getByRole('button', { name: 'Start Journey', exact: true }).waitFor({ timeout: 8000 }).catch(async error => {
        console.log('Journey page:', page.url(), (await page.locator('body').innerText()).slice(0, 1200))
        throw error
      })
      await page.getByRole('button', { name: 'Start Journey', exact: true }).click()
      const journey = page.getByRole('region', { name: 'Active journey' })
      await journey.getByRole('heading', { name: 'Duomo di Milano', exact: true }).waitFor()
      await page.getByLabel('Ask AI Guide').fill("I'm at the Duomo")
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      await page.getByRole('button', { name: 'Confirm arrival: Duomo di Milano', exact: true }).click()
      await journey.getByRole('button', { name: 'Explain this place', exact: true }).waitFor()
      await page.reload()
      await journey.getByRole('button', { name: 'Explain this place', exact: true }).click()
      await page.getByRole('link', { name: 'Milan Cathedral', exact: true }).waitFor({ timeout: 45000 })
      await page.getByRole('img', { name: 'Travel inspiration for Milan' }).last().waitFor()
      await page.getByRole('button', { name: 'Listen', exact: true }).click()
      assert.equal(await page.evaluate(() => window.__spoken), 1)
      await page.getByRole('button', { name: 'Stop audio', exact: true }).click()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
      await page.screenshot({ path: path.join(__dirname, '.artifacts', `journey-${width}.png`), fullPage: true })
      await page.getByRole('button', { name: 'plan', exact: true }).click()
      await page.getByRole('region', { name: 'Trip itinerary' }).waitFor()
      await page.getByRole('button', { name: 'guide', exact: true }).click()
      if (!(await journey.locator('details').first().evaluate(element => element.open))) await journey.getByText('Stop options').click()
      await journey.getByRole('button', { name: 'Mark visited', exact: true }).click()
      await journey.getByRole('button', { name: 'Next stop', exact: true }).click()
      await journey.getByRole('heading', { name: 'Flexible gallery stop', exact: true }).waitFor()
      if (!(await journey.locator('details').first().evaluate(element => element.open))) await journey.getByText('Stop options').click()
      await journey.getByRole('button', { name: 'Skip stop', exact: true }).click()
      await journey.getByRole('button', { name: 'Next stop', exact: true }).click()
      await journey.getByText('Day complete', { exact: true }).waitFor()
      console.log(`${width}px: real auth/API journey, Duomo resolution, source/AI explanation, refresh, speech invocation, Plan and completion passed`)
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
    if (user) await fetch(`${auth}/auth/v1/admin/users/${user}`, { method: 'DELETE', headers: { apikey: admin, Authorization: 'Bearer ' + admin } })
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
