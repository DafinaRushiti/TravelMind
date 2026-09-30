const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'mixed-trip', title: 'Pristina trip', destination_name: 'Pristina', destination_country: 'Kosovo', destination_timezone: 'Europe/Belgrade', start_date: '2026-09-28', end_date: '2026-09-30', revision: 1 }
const days = [1, 2, 3].map(day_number => ({ id: `mixed-day-${day_number}`, day_number, date: `2026-09-${27 + day_number}`, items: [] }))
// Controlled provider fixtures, not evidence that these venues exist.
const candidates = [
  ['breakfast', 'Fixture Breakfast', 'catering.restaurant', '08:00'],
  ['sight-one', 'Fixture Museum', 'tourism.sights', '10:00'],
  ['coffee', 'Fixture Cafe', 'catering.cafe', '12:00'],
  ['sight-two', 'Fixture Monument', 'tourism.sights', '14:00'],
  ['dinner', 'Fixture Dinner', 'catering.restaurant', '19:00'],
].map(([id, name, category, start_time]) => ({ id, name, category, start_time, latitude: 42.66, longitude: 21.16, address: 'Fixture Pristina', provider: 'Geoapify', attribution: 'Fixture Geoapify' }))
const allScenarios = require('./saved-day-mixed-cases.cjs')
const scenarios = process.argv.includes('--single-stop') ? allScenarios.filter(value => value.id === 'single-cafe-ordinal') : process.argv.includes('--recovery') ? allScenarios.filter(value=>['unclear-stop','partial-places'].includes(value.id)) : allScenarios
const previewOnly = process.argv.includes('--preview-only')
const activeOnly = process.argv.includes('--active-journey')
async function run() {
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const results = []
  try {
    for (const scenario of scenarios.filter(value => Boolean(value.activeJourney) === activeOnly && (!previewOnly || !value.followUp) && (!process.env.SCENARIO_ID || value.id === process.env.SCENARIO_ID))) for (const width of scenario.responsive ? [360, 768, 1440] : [1440]) {
      const { message } = scenario
      const targetDay = days[(scenario.targetDay ?? 2) - 1]
      const localDays = structuredClone(days)
      if (scenario.existing) localDays[1].items.push({ id: 'existing-stop', title: 'Existing fixed stop', position: 0, start_time: '07:00:00', duration_minutes: 30, is_fixed: true, external_place_id: 'existing', place_provider: 'geoapify', place_latitude: 42.66, place_longitude: 21.16 })
      const selected = candidates.filter(place => scenario.singleSight ? false : scenario.singleCoffee ? place.id === 'coffee' : place.category !== 'tourism.sights')
      for (let index = 0; index < (scenario.sights ?? 2); index++) selected.push({ ...candidates[1], id: `sight-${index}`, name: `Fixture Sight ${index + 1}`, start_time: `${String(10 + index).padStart(2, '0')}:00` })
      const coffee = selected.find(place => place.id === 'coffee')
      if (coffee) coffee.start_time = scenario.coffeeTime ?? '12:00'
      if (!scenario.singleCoffee && !scenario.singleSight) selected.find(place => place.id === 'dinner').start_time = scenario.dinnerTime ?? '19:00'
      selected.sort((a, b) => a.start_time.localeCompare(b.start_time))
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      // Keep "today" anchored to the fixture trip's second day across run dates.
      await page.clock.install({ time: new Date('2026-09-29T12:00:00Z') })
      page.setDefaultTimeout(10000)
      const calls = []; const browserErrors = []; let writes = 0; let attempts = 0
      page.on('pageerror', error => browserErrors.push(error.message))
      await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'mixed-user' } })), { project })
      await page.route('**/*', route => {
        const url = new URL(route.request().url()); const method = route.request().method()
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'mixed-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        calls.push({ path: url.pathname, method, body: route.request().postDataJSON() })
        let json = {}
        if (url.pathname === '/api/trips') json = { trips: [trip], hasMore: false }
        else if (url.pathname.endsWith('/itinerary')) json = { trip, days: localDays }
        else if (url.pathname.endsWith('/journey')) json = { journey: scenario.activeJourney ? { day_id: targetDay.id, current_item_id: 'existing-stop', progress: {}, revision: 1, itinerary_revision: 1 } : null, itineraryChanged: false }
        else if (url.pathname.endsWith('/origin')) json = { origin: null }
        else if (url.pathname.endsWith('/route')) json = { route: null }
        else if (url.pathname === '/api/favorites') json = { favorites: [], hasMore: false }
        else if (url.pathname.startsWith('/api/places/trip/')) json = { places: selected }
        else if (url.pathname.endsWith('/image')) json = { image: null }
        else if (url.pathname === '/api/ai/chat') json = { reply: 'You could visit a cafe, two sights, and restaurants for breakfast and dinner. Which would you like?' }
        else if (url.pathname === '/api/ai/itinerary/day-proposals') {
          attempts++
          assert.equal(route.request().postDataJSON().trip_id, trip.id)
          const requestedDays = (scenario.requestedDays ?? [scenario.targetDay ?? 2]).map(number => days[number - 1])
          assert.deepEqual(route.request().postDataJSON().day_ids, requestedDays.map(day => day.id))
          if (scenario.providerFailure && attempts === 1) return route.fulfill({ status: 502, json: { error: { code: 'AI_UNAVAILABLE', message: 'Planning temporarily unavailable. Try again.' } } })
          if(scenario.clarify && attempts === 1)return route.fulfill({status:422,json:{error:{code:'SAVED_DAY_CLARIFICATION',message:'Would you like a cafe or a sight?'}}})
          if (scenario.singleSight) {
            assert.equal(attempts, 2, 'One category answer completes clarification')
            assert.equal(route.request().postDataJSON().preferences, message + '. Clarification: sight', 'Retain the original request and category answer')
            assert.equal(selected.length, 1, 'Exactly one new sight')
            assert.ok(selected.every(place => place.category.startsWith('tourism.sights')), 'Sight fixtures cannot be cafes')
          }
          const additions = selected.map(place => ({ item_id: null, place_id: place.id, name: place.name, start_time: place.start_time, duration_minutes: 45, role: place.id === 'coffee' ? 'coffee' : place.id === 'breakfast' ? 'breakfast' : place.id === 'dinner' ? 'dinner' : 'sight' }))
          if (scenario.expectedRoles) assert.deepEqual(additions.map(item => item.role), scenario.expectedRoles)
          json = { proposal: { id: '00000000-0000-4000-8000-000000000003', trip_id: trip.id, expires_at: new Date(Date.now() + 600000).toISOString(), days: requestedDays.map(day => ({ day_id: day.id, day_date: day.date, availability_notice: scenario.partial ? 'I could find only 1 of 3 requested new stops. Review these verified options.' : null, retained_stop_count: scenario.existing && day.id === targetDay.id ? 1 : 0, items: additions, full_schedule: additions, schedule_review: { note: 'Fixture walking review' } })) } }
        }
        else if (url.pathname.endsWith('/day-proposals/00000000-0000-4000-8000-000000000003/apply')) { writes++; json = { proposal: { trip_id: trip.id, status: 'applied' } } }
        else if (url.pathname === '/api/ai/itinerary/proposals') {
          assert.equal(route.request().postDataJSON().trip_id, trip.id)
          assert.equal(route.request().postDataJSON().day_id, targetDay.id)
          attempts++
          if (scenario.providerFailure && attempts === 1) return route.fulfill({ status: 502, json: { error: { code: 'AI_UNAVAILABLE', message: 'Planning temporarily unavailable. Try again.' } } })
          json = { proposal: { id: 'mixed-proposal', trip_id: trip.id, expires_at: new Date(Date.now() + 600000).toISOString(), items: selected.map(place => ({ favorite_id: place.id, day_id: targetDay.id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, start_time: place.start_time, duration_minutes: 45 })) } }
        } else if (method !== 'GET') {
          writes++
          return route.fulfill({ status: 409, json: { error: { code: 'TEST_UNEXPECTED_WRITE', message: 'Do not save before confirmation.' } } })
        }
        return route.fulfill({ json })
      })
      try {
        await page.goto(`${base}/ai-guide?trip=${trip.id}&day=${days[(scenario.initialDay ?? scenario.targetDay ?? 2)-1].id}`)
        await page.getByRole('combobox', { name: 'Trip day' }).selectOption(days[(scenario.initialDay ?? scenario.targetDay ?? 2)-1].id)
        if (scenario.activeJourney) await page.getByText(/On your journey/).waitFor()
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        if(scenario.clarify){
          for(const reply of scenario.replies ?? ['a cafe at 08:00 please']) {
            await page.getByText('Would you like a cafe or a sight?',{exact:true}).waitFor()
            const choices = page.getByRole('group', { name: 'Place type choices' })
            await choices.waitFor()
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Category controls fit the viewport')
            if (scenario.singleSight && width === 360) {
              await choices.getByRole('button', { name: 'Sight', exact: true }).click()
              assert.ok(await page.getByRole('textbox', { name: 'Ask AI Guide' }).evaluate(element => element === document.activeElement), 'Return focus to composer')
            } else {
              await page.getByRole('textbox',{name:'Ask AI Guide'}).fill(reply)
              await page.getByRole('button',{name:'Send',exact:true}).click()
            }
            assert.equal(await page.getByRole('textbox',{name:'Ask AI Guide'}).inputValue(),'')
            await page.waitForTimeout(100)
          }
          const requests=calls.filter(call=>call.path==='/api/ai/itinerary/day-proposals')
          for (const [index,reply] of (scenario.replies ?? []).entries()) assert.ok(requests[index+1].body.preferences.includes('Clarification: '+reply))
        }
        if (scenario.followUp) {
          await page.getByRole('heading', { name: 'Review proposed additions', exact: true }).waitFor()
          await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(scenario.followUp)
          await page.getByRole('button', { name: 'Send', exact: true }).click()
          await page.getByText(/reviewed places and visit times are saved/).waitFor()
          assert.equal(writes, 1, 'Follow-up applies the reviewed proposal once')
          results.push({ scenario: scenario.id, regressionId: scenario.regressionId ?? null, width, message, replies: scenario.replies ?? [], targetDay: targetDay.day_number, expectedRoles: scenario.expectedRoles ?? null, proposalStopCount: selected.length, attempts, writes, passed: true })
          await page.close()
          continue
        }
        if (scenario.providerFailure) {
          await page.getByText('Planning temporarily unavailable. Try again.', { exact: true }).waitFor()
          await page.getByRole('button', { name: 'Try again', exact: true }).click()
        }
        await page.getByRole('heading', { name: 'Review proposed additions', exact: true }).waitFor()
        const review = page.getByRole('region', { name: 'Saved day proposal' })
        assert.equal(await review.locator('ol > li').count(), selected.length * (scenario.requestedDays?.length ?? 1), 'Requested meal, cafe and sightseeing counts on every requested day')
        for (const candidate of selected) await review.getByText(`${candidate.start_time} · ${candidate.name}`, { exact: false }).first().waitFor()
        assert.ok(await review.getByRole('button', { name: 'Confirm and save these stops' }).isEnabled())
        if(scenario.partial)await review.getByText('I could find only 1 of 3 requested new stops.',{exact:false}).waitFor()
        assert.ok(calls.some(call => call.path === '/api/ai/itinerary/day-proposals'), 'Request a reviewable proposal for the selected day, without favorites')
        assert.equal(writes, 0, 'No itinerary writes before explicit confirmation')
        if (scenario.singleSight) {
          assert.equal(attempts, 2, 'No repeated category request after sight')
          assert.equal(await page.getByText('Would you like a cafe or a sight?', { exact: true }).count(), 1, 'Keep one clarification in conversation history')
          assert.equal(await page.getByRole('group', { name: 'Place type choices' }).count(), 0, 'Remove answered category actions')
          assert.equal(await review.getByText('Fixture Cafe', { exact: false }).count(), 0, 'A cafe cannot satisfy a sight request')
          assert.ok(calls.filter(call => call.path === '/api/ai/itinerary/day-proposals').every(call => JSON.stringify(call.body.day_ids) === JSON.stringify([targetDay.id])))
          assert.equal(await page.getByRole('combobox', { name: 'Trip day' }).inputValue(), days[2].id, 'Explicit Day 1 overrides selected Day 3 without changing selection')
        }
        if(scenario.delegate){
          await page.getByRole('textbox',{name:'Ask AI Guide'}).fill(scenario.delegate)
          await page.getByRole('button',{name:'Send',exact:true}).click()
          await page.getByText('I prepared the verified stops and times below.',{exact:false}).waitFor()
          assert.equal(writes,0,'Delegating does not bypass exact review')
          const sent=calls.find(call=>call.path==='/api/ai/itinerary/day-proposals')
          assert.ok(sent,'Single cafe uses verified proposal flow')
        }
        if (scenario.cancel) {
          await review.getByRole('button', { name: 'Discard proposal', exact: true }).click()
          assert.equal(await page.getByRole('heading', { name: 'Review proposed additions', exact: true }).count(), 0)
          assert.equal(writes, 0, 'Discard does not save')
        }
        assert.deepEqual(browserErrors, [])
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        results.push({ scenario: scenario.id, regressionId: scenario.regressionId ?? null, width, message, replies: scenario.replies ?? [], targetDay: targetDay.day_number, expectedRoles: scenario.expectedRoles ?? null, proposalStopCount: selected.length, attempts, writes, passed: true })
      } catch (error) {
        fs.writeFileSync(path.join(__dirname, `.artifacts/saved-day-${scenario.id}-${width}.txt`), await page.locator('body').innerText().catch(() => 'Body unavailable'))
        results.push({ scenario: scenario.id, width, message, passed: false, error: error.message, browserErrors, writes, calls })
        console.error(`${width}px ${scenario.id} FAIL: ${error.message.split('\n')[0]}. Calls: ${calls.filter(call => call.method === 'POST').map(call => call.path).join(', ')}`)
      } finally { await page.close() }
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(__dirname, `.artifacts/saved-day-mixed-${activeOnly ? 'active' : previewOnly ? 'preview' : 'plan'}-report.json`), JSON.stringify({ checkedAt: new Date().toISOString(), mockedProviders: true, realAi: false, results }, null, 2))
  assert.ok(results.length > 0, 'Scenario filter must execute at least one case')
  assert.equal(results.filter(result => !result.passed).length, 0, 'Saved-day mixed-plan regressions failed; see .artifacts/saved-day-mixed-plan-report.json')
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
