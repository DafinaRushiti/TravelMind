const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); page.setDefaultTimeout(10000)
      let extracts = 0
      const discoveredCategories = []
      await page.addInitScript(({ project }) => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'clarity-user' } })), { project })
      await page.route('**/*', route => {
        const url = new URL(route.request().url()); let json = {}
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'clarity-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: url.pathname.includes('/styles/') ? { version: 8, sources: {}, layers: [] } : {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        if (url.pathname === '/api/trips') json = { trips: [], hasMore: false }
        else if (url.pathname === '/api/favorites') json = { favorites: [], hasMore: false }
        else if (url.pathname.endsWith('/planning-context')) { extracts++; json = { context: { destination: 'Paris', start_date: '2026-09-29', end_date: '2026-10-01', selected_day: null, interests: ['sights'], pace: 'balanced', max_walking_km: 6, commitments: [] }, questions: ['Which trip day would you like to plan first?'] } }
        else if (url.pathname.endsWith('/destinations/search')) json = { destinations: [{ id: 'paris', name: 'Paris', country: 'France', latitude: 48.85, longitude: 2.35, provider: 'Mapbox' }] }
        else if (url.pathname.endsWith('/trip-preview')) json = { destination: { id: 'paris', name: 'Paris', country: 'France', latitude: 48.85, longitude: 2.35, timezone: 'Europe/Paris', provider: 'Mapbox' }, days: ['2026-09-29', '2026-09-30', '2026-10-01'].map((date, i) => ({ date, day_number: i + 1 })), saved: false }
        else if (url.pathname === '/api/places/discover') {
          const category = route.request().postDataJSON().category
          discoveredCategories.push(category)
          json = { places: ['museums', 'beaches'].includes(category) ? [] : ['Museum', 'Park'].map((name, index) => ({ id: `place-${index}`, name, address: 'Paris', latitude: 48.85, longitude: 2.35, category: 'tourism.sights', provider: 'Geoapify', attribution: 'Fixture' })) }
        }
        else if (url.pathname.endsWith('/day-preview')) return route.fulfill({ status: 422, json: { error: { code: 'SCHEDULE_TRAVEL_CONFLICT', message: 'These visits and the verified walking time do not fit this day. Extend the time window, remove a stop, or split these stops across days. Your selected places are unchanged.' } } })
        return route.fulfill({ json })
      })
      await page.goto(`${base}/ai-guide`)
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('how to use this')
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      await page.getByText(/Plan for me drafts all days/).waitFor()
      assert.equal(extracts, 0, 'Help must not be interpreted as a new trip')
      await page.getByText('Planning style: Plan for me').click()
      await page.getByRole('button', { name: 'Choose with me', exact: true }).click()
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('Paris for three days from 29 September 2026, sights and more walking')
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      const chooser = page.getByRole('group', { name: 'Choose a planning day' })
      await chooser.getByRole('button', { name: /Day 1/ }).waitFor()
      assert.equal(await chooser.getByRole('button').count(), 3)
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill('what you mean which trip')
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      await page.getByText(/I mean a day within your Paris trip/).waitFor()
      const transcript = await page.getByLabel('Trip brief conversation').innerText()
      assert.ok(transcript.indexOf('how to use this') < transcript.indexOf('Paris for three days from 29 September 2026'), 'Help must stay before the later trip description')
      assert.ok(transcript.indexOf('Plan for me drafts all days') < transcript.indexOf('Paris for three days from 29 September 2026'), 'The help answer must stay beside its question')
      assert.ok(transcript.indexOf('Paris for three days from 29 September 2026') < transcript.indexOf('what you mean which trip'), 'The day clarification must follow the trip description')
      assert.equal(extracts, 1, 'A question about the day selector must not re-extract the trip')
      await chooser.getByRole('button', { name: /Day 2/ }).click()
      await page.getByText(/Choosing places for Day 2/).waitFor()
      assert.equal(extracts, 1, 'Day buttons do not call AI again')
      assert.equal(await page.getByText('Which trip day would you like to plan first?', { exact: true }).count(), 0)
      await page.getByRole('button', { name: 'Find places', exact: true }).click()
      for (const [label, category] of [['Museums & culture', 'museums'], ['Beaches', 'beaches']]) {
        const response = page.waitForResponse(value => new URL(value.url()).pathname === '/api/places/discover' && value.request().postDataJSON()?.category === category)
        await page.getByRole('button', { name: label, exact: true }).click()
        await response
        await page.getByText(/No more .* found near this city center/).waitFor()
        assert.equal(discoveredCategories.at(-1), category)
      }
      await page.getByRole('button', { name: 'Sights', exact: true }).click()
      await page.getByRole('button', { name: 'Include in preview', exact: true }).first().waitFor()
      await page.getByRole('button', { name: 'Include in preview', exact: true }).first().click()
      await page.getByRole('button', { name: 'Include in preview', exact: true }).first().click()
      await page.getByRole('button', { name: 'Schedule selected places in Plan', exact: true }).click()
      await page.getByRole('button', { name: 'Suggest day plan', exact: true }).click()
      await page.getByRole('alert').filter({ hasText: /split these stops across days/ }).waitFor()
      await page.getByText(/2 places chosen/).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
      await page.goto(`${base}/explore`)
      for (const label of ['Museums & culture', 'Beaches']) {
        await page.getByRole('button', { name: label, exact: true }).click()
        assert.equal(await page.getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed'), 'true')
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Explore category row must not overflow the page')
      await page.close(); console.log(`${width}px: help, guided day choices and selected-day next action passed`)
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
