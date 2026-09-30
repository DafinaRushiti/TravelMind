const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

// Local UI contract fixture. Provider correctness is covered by focused server tests.
async function run() {
  const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
  const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
  const artifacts = path.join(__dirname, '.artifacts')
  fs.mkdirSync(artifacts, { recursive: true })
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } })
      await page.addInitScript(() => {
        const viewport = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 })
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
      })
      const city = { id: 'city-milan', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }
      const days = Array.from({ length: 5 }, (_, i) => ({ date: `2028-09-${25 + i}`, day_number: i + 1 }))
      const places = days.map((_, i) => ({ id: `place-${i}`, name: `Verified stop ${i + 1}`, latitude: 45.46, longitude: 9.19, address: 'Milan', category: 'tourism', provider: 'Geoapify', attribution: 'Geoapify' }))
      let brief = { destination: 'Milan', start_date: null, end_date: null, selected_day: null, interests: [], pace: 'relaxed', commitments: [], duration_days: 5 }
      let saves = 0
      await page.route('**/api/**', async route => {
        const url = new URL(route.request().url()).pathname
        const body = route.request().postDataJSON()
        let json = { trips: [], favorites: [], hasMore: false }
        if (url.endsWith('/planning-context')) {
          let questions = ['What are your exact arrival and departure dates, including the year?']
          if (body.message.includes('31')) questions = ['September 31 does not exist. What arrival date did you mean?']
          else if (body.message.includes('25')) { brief = { ...brief, start_date: '2028-09-25', proposed_end_date: '2028-09-29' }; questions = ['Should I plan five days from September 25 through September 29?'] }
          else if (body.message === 'yes') { brief = { ...brief, end_date: '2028-09-29', proposed_end_date: null }; questions = [] }
          else if (body.message === 'surprise me') questions = []
          json = { context: brief, questions }
        } else if (url.endsWith('/destinations/search')) json = { destinations: [city] }
        else if (url.endsWith('/trip-preview')) json = { destination: city, days, saved: false }
        else if (url.endsWith('/select-places')) json = { places, days: days.map((day, i) => ({ date: day.date, place_ids: [places[i].id] })) }
        else if (url.endsWith('/day-preview')) {
          const place = places.find(value => value.id === body.place_ids[0])
          json = { preview: { destination: city, day_date: body.day_date, items: [{ ...place, place_id: place.id, start_time: '09:00', duration_minutes: 60, duration_is_suggestion: true }], route: null, route_unavailable: false, saved: false } }
        } else if (url.endsWith('/multi-day-proposals')) json = { proposal: { id: '00000000-0000-4000-8000-000000000001', title: 'Milan trip', destination_name: 'Milan', start_date: days[0].date, end_date: days[4].date, day_date: days[0].date, expires_at: new Date(Date.now() + 600000).toISOString(), status: 'pending', trip_id: null, operations: [], multi_day_operations: days.map((day, i) => ({ dayDate: day.date, placeId: places[i].id, name: places[i].name, startTime: '09:00', durationMinutes: 60 })) } }
        else if (url.endsWith('/apply')) { saves += 1; json = { proposal: { id: '00000000-0000-4000-8000-000000000001', status: 'applied', trip_id: 'trip-fixture' } } }
        await route.fulfill({ json })
      })
      await page.route('**/auth/v1/**', route => route.fulfill({ json: { user: { id: 'conversation-fixture' } } }))
      await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'conversation-fixture' } })), { project })
      await page.goto(`${process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'}/ai-guide`)
      async function send(message) {
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
      }
      await send('Milan for 5 days')
      await page.getByText(/What are your exact arrival/).waitFor()
      await send('skip')
      await send('September 31 2028')
      await page.getByText(/September 31 does not exist/).waitFor()
      await send('September 25 2028')
      await page.getByText(/Should I plan five days/).waitFor()
      await send('yes')
      await page.getByText(/What would you like to see or eat/).waitFor()
      assert.equal(await page.getByText(/^How much would you like to walk/).first().isVisible(), false, 'Interests come before walking')
      await send('surprise me')
      await page.getByText(/^How much would you like to walk/).first().waitFor()
      await send('skip')
      await page.getByText(/I drafted 5 days/).waitFor()
      await page.getByRole('button', { name: 'Confirm and create trip' }).waitFor()
      assert.equal(saves, 0)
      assert.equal(await page.getByRole('textbox', { name: 'Brief destination' }).isVisible(), false)
      const composer = await page.getByRole('textbox', { name: 'Ask AI Guide' }).boundingBox()
      assert.ok(composer.y + composer.height <= 850)
      const messages = page.getByLabel('Chat messages', { exact: true })
      await messages.evaluate(element => { element.scrollTop = element.scrollHeight })
      await page.evaluate(() => window.scrollTo(0, 500))
      assert.equal(await page.evaluate(() => window.scrollY), 0, 'Only conversation scrolls, not document')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No horizontal overflow')
      if (width < 768) {
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).focus()
        await page.evaluate(() => {
          Object.assign(visualViewport, { height: 380, offsetTop: 35 })
          visualViewport.dispatchEvent(new Event('resize'))
        })
        await page.waitForFunction(() => {
          const input = document.getElementById('ai-guide-message')?.getBoundingClientRect()
          return document.querySelector('[data-keyboard-open="true"]') && input && input.bottom <= 415
        })
        const input = await page.getByRole('textbox', { name: 'Ask AI Guide' }).boundingBox()
        const send = await page.getByRole('button', { name: 'Send', exact: true }).boundingBox()
        const panel = await page.getByRole('region', { name: 'AI Guide conversation' }).boundingBox()
        assert.ok(input.y + input.height <= 415 && input.y + input.height >= 340, `Composer follows keyboard viewport: ${JSON.stringify({ input, send, panel })}`)
        assert.ok(send.x + send.width <= width && send.y + send.height <= 415, 'Send remains fully visible')
        assert.ok(Math.abs(panel.y + panel.height - 407) <= 2, 'Chat fills viewport with only shell padding below')
        assert.equal(await page.getByRole('textbox', { name: 'Ask AI Guide' }).evaluate(element => getComputedStyle(element).fontSize), '16px', 'Prevent iOS input zoom')
        await page.screenshot({ path: path.join(artifacts, `conversation-keyboard-${width}.png`) })
        await page.evaluate(() => {
          Object.assign(visualViewport, { height: innerHeight, offsetTop: 0 })
          visualViewport.dispatchEvent(new Event('resize'))
        })
      }
      await page.screenshot({ path: path.join(artifacts, `conversation-${width}.png`) })
      await page.getByRole('button', { name: 'Confirm and create trip' }).click()
      await page.getByText('Trip saved.', { exact: false }).waitFor()
      assert.equal(saves, 1)
      console.log(`${width}px: conversational questions, automatic lookup/planning, collapsed form, explicit save passed`)
      await page.close()
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
