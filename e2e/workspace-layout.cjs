const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { parse } = require('dotenv')

// Isolated visual fixture: no real account or provider calls.
async function run() {
  const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
  const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
  const artifacts = path.join(__dirname, '.artifacts')
  fs.mkdirSync(artifacts, { recursive: true })
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true })
  try {
    const page = await browser.newPage()
    await page.route('**/api/**', route => route.fulfill({ json: { trips: [], hasMore: false } }))
    await page.route('**/auth/v1/**', route => route.fulfill({ json: { user: { id: 'layout-fixture' } } }))
    await page.addInitScript(({ project }) => {
      localStorage.setItem(`sb-${project}-auth-token`, JSON.stringify({ access_token: 'layout-fixture', refresh_token: 'layout-fixture', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'layout-fixture', email: 'layout@example.test' } }))
    }, { project })
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 })
      await page.goto('http://localhost:5173/ai-guide')
      const composer = page.getByRole('textbox', { name: 'Ask AI Guide' })
      await composer.waitFor()
      const box = await composer.boundingBox()
      assert.ok(box && box.y >= 0 && box.y + box.height <= 850, `${width}: composer outside viewport`)
      const bounds = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }))
      assert.ok(bounds.width <= width + 1, `${width}: horizontal overflow`)
      assert.ok(bounds.height <= 851, `${width}: page scrolls below viewport`)
      await composer.fill('Keep my draft')
      await page.getByRole('button', { name: /^plan$/i }).click()
      await page.getByRole('button', { name: /^guide$/i }).click()
      assert.equal(await composer.inputValue(), 'Keep my draft')
      const text = await page.locator('body').innerText()
      assert.ok(!/[\u00c2\u00c3\u00e2][\u0080-\u00bf\u20ac\u2020]/.test(text), `${width}: corrupted punctuation`)
      await page.screenshot({ path: path.join(artifacts, `workspace-${width}.png`) })
      console.log(`${width}px: composer visible, no page overflow, draft preserved`)
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
