const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')

const base = process.env.TRAVELMIND_BROWSER_URL || 'http://host.docker.internal:5173'
const authBase = process.env.TRAVELMIND_LOCAL_AUTH_URL || 'http://host.docker.internal:54321'
if (!['localhost', '127.0.0.1', 'host.docker.internal'].includes(new URL(base).hostname)) throw new Error('Local browser test only.')
if (!['localhost', '127.0.0.1', 'host.docker.internal'].includes(new URL(authBase).hostname)) throw new Error('Local auth only.')

async function run() {
  const browser = await chromium.launch({ headless: true })
  const width = Number(process.env.TRAVELMIND_WIDTH || 360)
  const context = await browser.newContext({ viewport: { width, height: 850 } })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.on('response', response => {
    const url = new URL(response.url())
    const path = url.pathname
    if (path.startsWith('/api/ai/')) console.log(`API ${path}: ${response.status()}`)
    if (url.hostname.endsWith('mapbox.com') && response.status() >= 400) console.log(`Mapbox ${url.hostname}: ${response.status()}`)
  })
  async function checkAccessibility(stage) {
    await page.addScriptTag({ path: axePath })
    const findings = await page.evaluate(async () => (await window.axe.run(document)).violations.map(rule => `${rule.id}: ${rule.nodes.map(node => node.target.join(' ')).join(', ')}`))
    assert.deepEqual(findings, [], `${stage} accessibility findings: ${findings.join('; ')}`)
  }
  let userId
  try {
    await page.goto(`${base}/register`)
    await page.getByLabel('Full name').fill('Planning Smoke')
    await page.getByLabel('Email address').fill(`planning-smoke-${Date.now()}@example.test`)
    await page.getByLabel('Password').fill('LocalBrowserSmoke123!')
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL(`${base}/`)
    userId = await page.evaluate(() => {
      const value = Object.values(localStorage).find(text => text.includes('access_token') && text.includes('"user"'))
      return value ? JSON.parse(value).user.id : null
    })
    console.log('Signed in with a disposable local account')
    await page.goto(`${base}/ai-guide`)
    await page.locator('textarea[placeholder^="Ask about"]').fill('I want a relaxed architecture and art trip to Barcelona, Spain on October 15, 2026. No bookings.')
    await page.getByRole('button', { name: 'Send' }).click()
    await page.getByRole('heading', { name: 'Your trip brief', exact: true }).waitFor({ timeout: 30000 }).catch(async error => {
      console.error('Guide alerts:', await page.getByRole('alert').allTextContents())
      throw error
    })
    console.log('AI extracted an editable trip brief')
    await page.getByLabel('Brief arrival date').fill('2026-10-15')
    await page.getByLabel('Brief departure date').fill('2026-10-15')
    await page.getByRole('button', { name: 'Find my destination' }).click()
    await page.getByRole('button', { name: /Barcelona, Spain/i }).first().click()
    await page.getByText(/Verified: Barcelona/).waitFor()
    console.log('Verified Barcelona and its trip day')
    await page.getByRole('button', { name: 'Find places', exact: true }).click()
    await page.getByRole('button', { name: 'Include in preview' }).first().click()
    await page.getByRole('button', { name: 'Include in preview' }).first().click()
    assert.ok(await page.getByText('2 places included in this unsaved preview.').isVisible())
    console.log('Included two real places without favorites')
    await page.getByRole('heading', { name: 'Places in your preview' }).locator('..').getByRole('button', { name: 'View on map' }).first().click()
    assert.equal(await page.locator('section[aria-label="Day map"] .h-40').count(), 1)
    if (width < 1024) await page.getByRole('button', { name: /^guide$/i }).click()
    await page.getByRole('button', { name: 'Suggest day plan' }).click()
    const outcome = await Promise.race([
      page.getByText(/Unsaved preview · 2026-10-15/).waitFor({ timeout: 40000 }).then(() => 'planned'),
      page.getByRole('alert').filter({ hasText: /generated day plan was invalid|AI day planning is temporarily unavailable/i }).waitFor({ timeout: 40000 }).then(() => 'fallback'),
    ])
    if (outcome === 'fallback') {
      await page.getByRole('button', { name: 'Build manual plan' }).click()
      await page.getByText(/Unsaved preview · 2026-10-15/).waitFor()
      console.log('Recovered with an editable manual day plan')
    } else console.log('Generated a day plan')
    await page.getByRole('button', { name: 'Add this day to trip preview' }).click()
    await page.getByRole('button', { name: 'Prepare final review' }).click()
    await page.getByRole('button', { name: 'Confirm and create trip' }).waitFor({ timeout: 30000 })
    await page.getByText(/Mapbox: .* km/).waitFor({ timeout: 15000 })
    await checkAccessibility('Exact review')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reducedAnimation = await page.locator('section[aria-label="Confirm new trip"]').evaluate(element => getComputedStyle(element).animationDuration)
    assert.ok(reducedAnimation === '1e-05s' || reducedAnimation === '0.00001s' || reducedAnimation === '0s', `Reduced motion duration: ${reducedAnimation}`)
    console.log('Reviewed the exact pending save')
    await page.getByRole('button', { name: 'Confirm and create trip' }).click()
    await page.getByText('Trip saved.').waitFor({ timeout: 30000 })
    const tripLink = await page.getByRole('link', { name: 'Open your trip' }).getAttribute('href')
    assert.ok(tripLink?.startsWith('/trips/'))
    await page.goto(`${base}/`)
    await page.getByText('Barcelona trip').first().waitFor({ timeout: 15000 })
    await page.waitForTimeout(1000)
    if (process.env.TRAVELMIND_SCREENSHOTS === '1') {
      fs.mkdirSync('e2e/.artifacts', { recursive: true })
      await page.screenshot({ path: `e2e/.artifacts/saved-dashboard-${width}.png`, fullPage: true })
    }
    console.log(`Map canvas count: ${await page.locator('canvas.mapboxgl-canvas').count()}`)
    await checkAccessibility('Saved dashboard')
    console.log('Confirmed trip appears on the dashboard')
    await page.goto(`${base}${tripLink}`)
    await page.locator('main').first().waitFor()
    await page.locator('#trip-map').waitFor()
    const detailWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(detailWidth <= width + 2, `Trip details overflow at ${width}px`)
    assert.equal(await page.locator('#trip-map .h-36').count(), 1)
    await checkAccessibility('Trip details')
    if (process.env.TRAVELMIND_SCREENSHOTS === '1') await page.screenshot({ path: `e2e/.artifacts/trip-details-${width}.png`, fullPage: true })
    console.log('Saved trip details remain usable at this width')
  } finally {
    if (userId && process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY) {
      const key = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
      const response = await fetch(`${authBase}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } })
      if (!response.ok) console.error(`Local test-user cleanup failed: ${response.status}`)
    }
    await browser.close()
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
