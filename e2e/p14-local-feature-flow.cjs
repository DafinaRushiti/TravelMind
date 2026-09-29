// Real local Auth/Express/Postgres and live providers. No HTTP/auth mocks.
// All writes belong to a disposable local user, deleted in finally.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { createClient } = require('@supabase/supabase-js')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const root = path.resolve(__dirname, '..')
const artifacts = path.join(__dirname, '.artifacts')
const frontend = 'http://127.0.0.1:5175'
const local = JSON.parse(execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx --no-install supabase status -o json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
assert.equal(new URL(local.API_URL).hostname, '127.0.0.1', 'Disposable local Supabase only')
Object.assign(process.env, parse(fs.readFileSync(path.join(root, 'server/.env'))), { SUPABASE_URL: local.API_URL, SUPABASE_PUBLISHABLE_KEY: local.ANON_KEY, CLIENT_URL: frontend, NODE_ENV: 'development' })
const email = `p14-${randomUUID()}@example.test`, password = `Local-${randomUUID()}!`
process.env.AI_DEV_UNLIMITED_EMAIL = email
const report = { createdAt: new Date().toISOString(), model: process.env.OPENROUTER_MODEL, realAuth: true, realDatabase: true, database: 'disposable local Supabase', realAi: true, realPlaces: true, realRouting: true, mockedHttp: false, developmentUsageExemption: true, checks: [], cleanup: false }
// Observe real scheduling responses without replacing provider calls or saving prompts/credentials.
const aiProvider = require('../server/dist/services/ai-provider-request')
const fetchAi = aiProvider.fetchAiProvider
aiProvider.fetchAiProvider = async options => {
  const response = await fetchAi(options)
  const input = JSON.parse(options.body)
  const prompt = input.messages?.[1]?.content
  let context
  try { context = JSON.parse(prompt) } catch { /* Other AI operations do not have scheduling context. */ }
  if (context?.revision?.journey) {
    const output = await response.clone().json().catch(() => null)
    let generated
    try { generated = JSON.parse(output?.choices?.[0]?.message?.content) } catch { generated = { invalidJson: true } }
    report.activeScheduleDiagnostics ??= []
    report.activeScheduleDiagnostics.push({ constraints: context.constraints, journey: context.revision.journey, generated })
  }
  return response
}
fs.mkdirSync(artifacts, { recursive: true })
const flush = () => fs.writeFileSync(path.join(artifacts, 'p14-local-feature-report.json'), JSON.stringify(report, null, 2))
async function run() {
  const admin = createClient(local.API_URL, local.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const auth = createClient(local.API_URL, local.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  let userId, server, vite, browser
  async function check(name, fn) {
    try { const detail = await fn(); report.checks.push({ name, passed: true, detail }); console.log(`${name}: PASS`) }
    catch (error) { report.checks.push({ name, passed: false, error: error.message }); console.log(`${name}: FAIL ${error.message.slice(0, 220)}`) }
    flush()
  }
  try {
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    assert.ifError(created.error); userId = created.data.user.id
    const signed = await auth.auth.signInWithPassword({ email, password }); assert.ifError(signed.error)
    const dbCheck = await auth.from('trips').select('id').limit(1)
    assert.ok(!dbCheck.error, `Local database preflight: ${dbCheck.error?.code} ${dbCheck.error?.message}`)
    server = require('../server/dist/app').app.listen(0, '127.0.0.1')
    await new Promise(resolve => server.once('listening', resolve))
    const api = `http://127.0.0.1:${server.address().port}`
    const publicEnv = parse(fs.readFileSync(path.join(root, 'client/.env')))
    vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5175', '--strictPort'], { cwd: path.join(root, 'client'), env: { ...process.env, ...publicEnv, VITE_SUPABASE_URL: local.API_URL, VITE_SUPABASE_PUBLISHABLE_KEY: local.ANON_KEY, VITE_API_URL: api }, stdio: 'ignore' })
    for (let i = 0; i < 80; i++) { if (await fetch(frontend).then(r => r.ok).catch(() => false)) break; await new Promise(resolve => setTimeout(resolve, 250)) }
    async function request(url, method = 'GET', body) {
      const response = await fetch(api + url, { method, headers: { Authorization: `Bearer ${signed.data.session.access_token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      const result = response.status === 204 ? null : await response.json()
      assert.ok(response.ok, `${url}: ${response.status} ${result?.error?.code ?? ''} ${result?.error?.message ?? ''}`)
      return result
    }
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    const page = await browser.newPage({ viewport: { width: 360, height: 900 } })
    page.setDefaultTimeout(60000)
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await check('real-browser-sign-in', async () => {
      await page.goto(frontend + '/login')
      await page.getByLabel('Email address').fill(email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      try { await page.waitForURL(frontend + '/', { timeout: 15000 }) }
      catch { throw new Error(`Sign-in remained at ${new URL(page.url()).pathname}: ${(await page.getByRole('alert').allTextContents()).join(' ')}`) }
    })
    const trip = (await request('/api/trips', 'POST', { title: `P14 disposable ${Date.now()}`, destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-01', end_date: '2030-05-03' })).trip
    const days = []; let revision = trip.revision
    for (let day = 1; day <= 3; day++) days.push((await request(`/api/trips/${trip.id}/days`, 'POST', { expected_revision: revision++, date: `2030-05-0${day}` })).day)
    const { searchPlaces, searchNamedPlaces } = require('../server/dist/services/place-service')
    const sights = (await searchPlaces(9.1919, 45.4641, 'sights')).places
    assert.ok(sights.length)
    const named = (await searchNamedPlaces(9.1919, 45.4641, 'Sforzesco')).places
    const sight = named.find(item => item.name === 'Sforza Castle')
    assert.ok(sight, 'Use the exact provider-backed castle for source verification')
    const existing = (await request(`/api/trip-days/${days[0].id}/places`, 'POST', { place_id: sight.id, expected_revision: revision++ })).item
    await request(`/api/trip-items/${existing.id}`, 'PUT', { title: existing.title, start_time: '08:00', duration_minutes: 30, notes: null, expected_revision: revision++ })
    await request(`/api/trip-items/${existing.id}/fixed`, 'PUT', { is_fixed: true, expected_revision: revision++ })
    async function itinerary() { return request(`/api/trips/${trip.id}/itinerary`) }
    async function send(message) { await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message); await page.getByRole('button', { name: 'Send', exact: true }).click() }
    await page.goto(`${frontend}/ai-guide?trip=${trip.id}&day=${days[2].id}&view=guide`)
    await page.getByRole('option', { name: /Day 3/ }).waitFor({ state: 'attached' })
    await check('CHAT-01-real-short-sight-answer-explicit-day-confirmation', async () => {
      const before = await itinerary()
      let waiting = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/day-proposals') && r.request().method() === 'POST')
      await send('i want to add a new place for day 1')
      const clarification = await waiting; assert.equal(clarification.status(), 422)
      waiting = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/day-proposals') && r.request().method() === 'POST')
      await send('sight')
      const response = await waiting, result = await response.json()
      assert.equal(response.status(), 200, JSON.stringify(result.error))
      const proposal = result.proposal
      assert.equal(proposal.days.length, 1); assert.equal(proposal.days[0].day_id, days[0].id)
      assert.equal(proposal.days[0].items.length, 1); assert.equal(proposal.days[0].items[0].role, 'sight')
      assert.ok(proposal.days[0].items[0].category.startsWith('tourism.sights'))
      assert.deepEqual((await itinerary()).days, before.days, 'No itinerary write before confirmation')
      await page.getByRole('button', { name: 'Confirm and save these stops' }).click()
      await page.getByText('The reviewed places and visit times are saved. You can see them in Plan.', { exact: true }).waitFor()
      const after = await itinerary()
      assert.equal(after.days[0].items.length, 2); assert.equal(after.days[2].items.length, 0)
      // The atomic merge refreshes updated_at even when retained visit fields do not change.
      const visitFields = ({ updated_at, ...visit }) => visit
      assert.deepEqual(visitFields(after.days[0].items.find(item => item.id === existing.id)), visitFields(before.days[0].items[0]))
      await page.reload(); assert.equal((await itinerary()).days[0].items.length, 2)
      return { day: 1, selectedDay: 3, newCount: 1, category: proposal.days[0].items[0].category, existingFixedStopPreserved: true, persisted: true }
    })
    await check('CHAT-01-correction-repeat-cancel-real-routing', async () => {
      const before = await itinerary(); let count = 0
      const listener = req => { if (new URL(req.url()).pathname.endsWith('/day-proposals') && req.method() === 'POST') count++ }
      page.on('request', listener)
      await send('i want to add a new place for day 1')
      await page.getByRole('group', { name: 'Place type choices' }).waitFor()
      await send('i want to add a new place for day 1'); assert.equal(count, 1)
      await send('Actually Day 2')
      const waiting = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/day-proposals') && r.request().method() === 'POST')
      await send('cafe'); const response = await waiting; const result = await response.json()
      assert.equal(response.status(), 200, JSON.stringify(result.error))
      assert.equal(result.proposal.days[0].day_id, days[1].id)
      assert.equal(result.proposal.days[0].items.length, 1); assert.equal(result.proposal.days[0].items[0].role, 'coffee')
      await page.getByRole('button', { name: 'Discard proposal' }).click()
      await send('i want to add a new place for day 1'); await page.getByRole('group', { name: 'Place type choices' }).waitFor()
      await send('Cancel'); await page.getByText('I cancelled that request. Your saved trip is unchanged.', { exact: true }).waitFor()
      assert.deepEqual((await itinerary()).days, before.days)
      page.off('request', listener)
      return { correctedDay: 2, newCount: 1, role: 'coffee', duplicateRequestSuppressed: true, cancellationWrites: 0 }
    })
    await check('real-hotel-return-route', async () => {
      const before = await itinerary()
      const choices = (await request(`/api/trips/${trip.id}/origin/search`, 'POST', { query: 'Hotel Spadari' })).choices
      assert.ok(choices.length)
      await request(`/api/trips/${trip.id}/origin`, 'PUT', { query: 'Hotel Spadari', place_id: choices[0].id, kind: 'stay', return_to_origin: true, expected_revision: before.trip.revision })
      const route = await request(`/api/trips/${trip.id}/days/${days[0].id}/route`)
      assert.ok(route.origin.return_to_origin); assert.ok(route.route.distanceMeters > 0)
      const coords = route.route.geometry.coordinates
      assert.deepEqual(coords[0], coords[coords.length - 1], 'Route returns to the selected origin')
      return { verifiedOrigin: true, returnRoute: true, distanceMeters: route.route.distanceMeters }
    })
    const journeyUrl = `/api/trips/${trip.id}/days/${days[0].id}/journey`
    let state
    await check('real-journey-visited-state', async () => {
      const current = await itinerary()
      state = (await request(journeyUrl, 'POST', { action: 'start', item_id: null, expected_revision: 0, expected_trip_revision: current.trip.revision })).journey
      for (const action of ['arrive', 'visited', 'next']) state = (await request(journeyUrl, 'POST', { action, item_id: existing.id, expected_revision: state.revision, expected_trip_revision: current.trip.revision })).journey
      assert.equal(state.progress[existing.id], 'visited')
      return { visited: true, persisted: true }
    })
    await check('real-active-revision-fixed-and-progress-preservation', async () => {
      const before = await itinerary(), journeyBefore = (await request(journeyUrl)).journey
      const remaining = before.days[0].items.find(item => item.id !== existing.id)
      const revisionRequest = { trip_id: trip.id, day_id: days[0].id, request: `I am tired. Shorten ${remaining.title} to 20 minutes. Keep my visited stop unchanged.`, constraints: { pace: 'full', foodStop: false, maxWalkingKm: null, maxLegMeters: null, startTime: '08:00', endTime: '20:00' }, allow_fixed_changes: false, journey_only: true }
      let retriedInvalidOutput = false
      let reviewed
      try { reviewed = await request('/api/ai/day-revision/proposals', 'POST', revisionRequest) }
      catch (error) {
        if (!error.message.includes('502 AI_INVALID_OUTPUT')) throw error
        assert.deepEqual((await itinerary()).days, before.days, 'Rejected AI output must preserve the itinerary')
        assert.deepEqual((await request(journeyUrl)).journey, journeyBefore, 'Rejected AI output must preserve progress')
        retriedInvalidOutput = true
        reviewed = await request('/api/ai/day-revision/proposals', 'POST', revisionRequest)
      }
      const proposal = reviewed.proposal
      assert.deepEqual((await itinerary()).days, before.days)
      assert.ok(proposal.items.some(item => item.item_id === existing.id && item.start_time === '08:00' && item.duration_minutes === 30))
      assert.ok(proposal.items.some(item => item.item_id === remaining.id && item.duration_minutes === 20))
      await request(`/api/ai/day-revision/proposals/${proposal.id}/apply`, 'POST')
      const after = await itinerary(); assert.equal(after.days[0].items.find(item => item.id === remaining.id).duration_minutes, 20)
      assert.deepEqual((await request(journeyUrl)).journey.progress, journeyBefore.progress)
      assert.equal((await request(`/api/ai/day-revision/proposals/${proposal.id}/apply`, 'POST')).proposal.status, 'applied')
      return { duration: 20, existingFixedVisitedPreserved: true, exactApply: true, repeatIdempotent: true, retriedInvalidOutput }
    })
    await check('CHAT-09-real-selected-place-sourced-follow-up', async () => {
      const before = (await request(journeyUrl)).journey
      const result = await request(journeyUrl + '/guide', 'POST', { item_id: existing.id, message: 'Tell me about this place and why it matters.' })
      assert.equal(result.item_id, existing.id); assert.equal(result.kind, 'explanation')
      assert.ok(result.explanation || result.guide?.explanation)
      assert.ok(result.grounded && result.sources.length > 0, 'A matched castle source must support the explanation')
      const followup = await request(journeyUrl + '/guide', 'POST', { item_id: existing.id, message: 'Tell me more about why it was built.' })
      assert.equal(followup.item_id, existing.id)
      assert.ok(followup.grounded && followup.sources.length > 0)
      assert.deepEqual((await request(journeyUrl)).journey, before, 'Guidance never mutates journey progress')
      return { place: existing.title, selectedPlaceRetained: true, followupVerified: true, sources: result.sources.length, grounded: result.grounded }
    })
    await check('browser-no-page-errors', async () => { assert.deepEqual(errors, []) })
    if (!process.argv.includes('--saved-only')) await check('real-automatic-guided-new-trip-and-saved-journey', async () => {
      const child = spawn(process.execPath, [path.join(__dirname, 'live-account-browser.cjs')], { cwd: root, env: { ...process.env, TRAVELMIND_BROWSER_URL: frontend, TM_SMOKE_EMAIL: email, TM_SMOKE_PASSWORD: password, TM_LIVE_ALLOW_WRITES: '1', TM_LIVE_REPORT_NAME: 'p14-local-new-trip-report.json' }, stdio: ['ignore', 'pipe', 'pipe'] })
      child.stdout.on('data', data => process.stdout.write(data))
      child.stderr.on('data', data => process.stderr.write(data))
      const code = await new Promise(resolve => child.once('close', resolve))
      assert.equal(code, 0, 'See the separate local new-trip report')
      return { report: 'p14-local-new-trip-report.json', realDatabase: true, savedAndReopened: true }
    })
  } finally {
    if (browser) await browser.close()
    if (vite) vite.kill()
    if (server) await new Promise(resolve => server.close(resolve))
    if (userId) { const deleted = await admin.auth.admin.deleteUser(userId); report.cleanup = !deleted.error }
    flush()
  }
  if (!report.cleanup || report.checks.some(check => !check.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); report.fatal = error.message; flush(); process.exitCode = 1 })
