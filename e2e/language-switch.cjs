const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

const base = 'http://127.0.0.1:5174'
const project = new URL(parse(fs.readFileSync(path.join(__dirname, '../client/.env'))).VITE_SUPABASE_URL).hostname.split('.')[0]

async function run() {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  const results = []
  try {
    for (const width of [360, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(15000)
      await page.addInitScript(project => localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'fixture', refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'language-user', email: 'traveler@example.com' } })), project)
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: { user: { id: 'language-user', email: 'traveler@example.com' } } })
        if (url.hostname.endsWith('mapbox.com')) return route.fulfill({ json: {} })
        if (!url.pathname.startsWith('/api/')) return url.origin === base ? route.continue() : route.abort()
        if (url.pathname === '/api/profile') return route.fulfill({ json: { profile: { id: 'language-user', full_name: 'Traveler' } } })
        if (url.pathname.startsWith('/api/trips')) return route.fulfill({ json: { trips: [], days: [], hasMore: false } })
        return route.fulfill({ json: { favorites: [], hasMore: false } })
      })
      try {
        await page.goto(`${base}/settings`)
        await page.getByRole('heading', { name: 'Settings' }).waitFor()
        await page.getByRole('combobox', { name: 'Language' }).first().selectOption('sq')
        await page.getByRole('heading', { name: 'Cilësimet' }).waitFor()
        assert.equal(await page.locator('html').getAttribute('lang'), 'sq')
        await page.reload()
        await page.getByRole('heading', { name: 'Cilësimet' }).waitFor()
        await page.getByRole('combobox', { name: 'Gjuha' }).first().selectOption('de')
        await page.getByRole('heading', { name: 'Einstellungen' }).waitFor()
        await page.goto(`${base}/ai-guide`)
        await page.getByRole('heading', { name: 'Dein KI-Reisebegleiter' }).waitFor()
        assert.equal(await page.locator('html').getAttribute('lang'), 'de')
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
        results.push({ width, passed: true })
      } catch (error) { results.push({ width, passed: false, error: error.message }); console.error(`${width}px: ${error.message.split('\n')[0]}`) }
      await page.close()
    }
  } finally { await browser.close() }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/language-switch-report.json'), JSON.stringify({ mockedAuthAndApi: true, results }, null, 2))
  assert.equal(results.filter(result => !result.passed).length, 0)
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
