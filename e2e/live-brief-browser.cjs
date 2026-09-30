const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const dotenv = require('dotenv')
dotenv.config({ path: path.join(__dirname, '../server/.env') })
const { extractPlanningContext } = require('../server/dist/services/planning-context-service')
const project = new URL(dotenv.parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]
const base = 'http://127.0.0.1:5174'
async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const results = []
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(45000)
      const extracted = []
      await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'live-brief-user' } })), project)
      await page.route('**/*', async route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'live-brief-user' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        if (url.pathname.endsWith('/planning-context')) {
          try {
            const input = route.request().postDataJSON()
            const result = await extractPlanningContext(input.message, input.context)
            extracted.push(result)
            return route.fulfill({ json: result })
          } catch { return route.fulfill({ status: 502, json: { error: { message: 'Live AI extraction failed.' } } }) }
        }
        if (url.pathname.endsWith('/destinations/search')) return route.fulfill({ json: { destinations: [{ id: 'tirana', name: 'Tirana', country: 'Albania', latitude: 41.33, longitude: 19.82, provider: 'Mapbox' }] } })
        if (url.pathname.endsWith('/trip-preview')) {
          const brief = extracted.at(-1).context
          return route.fulfill({ json: { destination: { id: 'tirana', name: 'Tirana', country: 'Albania', latitude: 41.33, longitude: 19.82, timezone: 'Europe/Tirane', provider: 'Mapbox' }, days: [brief.start_date, brief.start_date.slice(0, 8) + '31', brief.end_date].map((date, index) => ({ date, day_number: index + 1 })), saved: false } })
        }
        return route.fulfill({ json: { trips: [], favorites: [], hasMore: false } })
      })
      try {
        await page.goto(`${base}/ai-guide`)
        const composer = page.getByRole('textbox', { name: 'Ask AI Guide' })
        await composer.fill('hey i wanna go to tirana from 30 october to 01 november this year, can u plan for me')
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await page.getByText(/Destination checked:/).waitFor()
        assert.equal(await page.getByText('When does your trip start, and how many days will you be there?', { exact: true }).count(), 0)
        await composer.fill('what do u mean, i told u')
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await page.getByText(/I have your trip dates/).waitFor()
        await composer.fill('less walking please')
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await page.waitForFunction(() => document.querySelector('#ai-guide-message').value === '')
        assert.equal(extracted.at(-1).context.max_walking_km, 2.5)
        assert.equal(extracted.at(-1).context.end_date, `${new Date().getUTCFullYear()}-11-01`)
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        results.push({ width, passed: true })
      } catch (error) {
        results.push({ width, passed: false, error: error.message })
        fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
        fs.writeFileSync(path.join(__dirname, `.artifacts/live-brief-${width}.txt`), await page.locator('body').innerText())
        console.error(error.message)
      }
      await page.close()
      console.log(`${width}px: ${results.at(-1).passed ? 'PASS' : 'FAIL'}`)
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-brief-browser-report.json'), JSON.stringify({ realAi: true, scope: 'Real React and planning service/OpenRouter; auth, destination and other HTTP responses are fixtures; no saved writes', results }, null, 2))
  if (results.some(result => !result.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
