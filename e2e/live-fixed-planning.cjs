const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const base = process.env.TRAVELMIND_BROWSER_URL || 'http://host.docker.internal:5174'
const authBase = process.env.TRAVELMIND_LOCAL_AUTH_URL || 'http://host.docker.internal:54321'
if (!['localhost', '127.0.0.1', 'host.docker.internal'].includes(new URL(base).hostname)) throw new Error('Local frontend only')
if (!['localhost', '127.0.0.1', 'host.docker.internal'].includes(new URL(authBase).hostname)) throw new Error('Local auth only')

async function run() {
  const browser = await chromium.launch({ headless: true })
  try {
    for (const width of [360, 1365]) {
      const context = await browser.newContext({ viewport: { width, height: 850 } })
      const page = await context.newPage()
      const selections = []
      const proposals = []
      page.on('request', request => {
        if (request.url().includes('/api/ai/new-trip/select-places')) selections.push(request.postDataJSON())
      })
      page.on('response', async response => {
        if (response.url().includes('/api/ai/new-trip/multi-day-proposals') && response.ok()) proposals.push((await response.json()).proposal)
      })
      if (process.env.TEST_REPLACEMENT_FAILURE === '1') {
        let failedOnce = false
        await page.route('**/api/ai/new-trip/replace-place', route => {
          if (failedOnce) return route.continue()
          failedOnce = true
          return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SIMULATED_PROVIDER_FAILURE', message: 'Simulated replacement failure.' } }) })
        })
      }
      if (process.env.SIMULATE_DAY_PREVIEW_FAILURE === '1') {
        let failedOnce = false
        await page.route('**/api/ai/new-trip/day-preview', route => {
          if (failedOnce) return route.continue()
          failedOnce = true
          return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SIMULATED_PROVIDER_FAILURE', message: 'Simulated planning failure.' } }) })
        })
      }
      page.setDefaultTimeout(30000)
      let userId
      try {
        await page.goto(`${base}/register`)
        await page.getByLabel('Full name').fill('Fixed Plan Smoke')
        await page.getByLabel('Email address').fill(`fixed-plan-${Date.now()}-${width}@example.test`)
        await page.getByLabel('Password').fill('LocalBrowserSmoke123!')
        await page.getByRole('button', { name: 'Create account' }).click()
        await page.waitForURL(`${base}/`)
        userId = await page.evaluate(() => {
          const value = Object.values(localStorage).find(text => text.includes('access_token') && text.includes('"user"'))
          return value ? JSON.parse(value).user.id : null
        })
        assert.ok(userId, 'A disposable local user signed in')
        await page.goto(`${base}/ai-guide`)
        const composer = page.getByRole('textbox', { name: 'Ask AI Guide' })
        await composer.fill(process.env.TEST_DAY_REPLAN === '1'
          ? 'Plan a relaxed trip to Milan, Italy from October 15 to October 16, 2026. I have a fixed visit to Madonnina del Duomo di Milano on October 15 at 10:00 for 90 minutes. I like architecture and pasta.'
          : 'Plan a one-day relaxed trip to Milan, Italy on October 15, 2026. I have a fixed visit to Madonnina del Duomo di Milano at 10:00 for 90 minutes. I like architecture and pasta.')
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await page.getByText(/Madonnina del Duomo di Milano/).first().waitFor({ timeout: 45000 })
        const fixed = page.getByRole('region', { name: 'Resolve fixed plans' })
        await fixed.waitFor()
        const selected = fixed.getByRole('combobox', { name: 'Fixed plan 1 verified place' })
        if (!await selected.inputValue()) await fixed.getByRole('button', { name: /Madonnina del Duomo di Milano/ }).first().click({ timeout: 20000 })
        if (process.env.SIMULATE_DAY_PREVIEW_FAILURE === '1') {
          const retry = page.getByRole('alert').filter({ hasText: 'Simulated planning failure' }).getByRole('button', { name: 'Try again' })
          await retry.waitFor({ timeout: 90000 })
          await retry.click()
        }
        await page.getByText(process.env.TEST_DAY_REPLAN === '1' ? /I drafted 2 days/ : /I drafted 1 day/).waitFor({ timeout: 90000 })
        await page.getByRole('button', { name: 'Confirm and create trip' }).waitFor({ timeout: 60000 })
        const review = page.getByRole('region', { name: 'Confirm new trip' })
        await review.getByText(/10:00.*Madonnina del Duomo di Milano.*90 min.*user-reported fixed plan/).waitFor()
        if (process.env.TEST_REPLACEMENT_FAILURE === '1') {
          const proposalCount = proposals.length
          await composer.fill('Replace the food stop on day 1 with a mall')
          await page.getByRole('button', { name: 'Send', exact: true }).click()
          await page.getByRole('alert').filter({ hasText: 'Simulated replacement failure' }).waitFor()
          assert.equal(await composer.inputValue(), 'Replace the food stop on day 1 with a mall')
          assert.equal(proposals.length, proposalCount, 'The failed replacement did not create a new review')
          await review.getByRole('button', { name: 'Confirm and create trip' }).waitFor()
        }
        if (process.env.TEST_DAY_REPLAN === '1') {
          const original = proposals.at(-1)
          assert.ok(original, 'Initial exact review is available')
          await composer.fill('Make day 2 about malls and restaurants')
          await page.getByRole('button', { name: 'Send', exact: true }).click()
          await page.getByText(/I rebuilt 2026-10-16 around your request/).waitFor({ timeout: 90000 })
          assert.equal(selections.at(-1).start_date, '2026-10-16')
          assert.equal(selections.at(-1).end_date, '2026-10-16')
          assert.deepEqual(selections.at(-1).interests.slice(0, 2), ['shopping', 'restaurants'])
          for (let attempt = 0; attempt < 60 && proposals.length < 2; attempt += 1) await page.waitForTimeout(1000)
          const updated = proposals.at(-1)
          assert.ok(updated && updated.id !== original.id, 'A fresh exact review replaced the old one')
          assert.deepEqual(updated.multi_day_operations.filter(item => item.dayDate === '2026-10-15'), original.multi_day_operations.filter(item => item.dayDate === '2026-10-15'))
          assert.ok(updated.fixed_commitments.some(item => item.dayDate === '2026-10-15' && item.startTime === '10:00' && item.durationMinutes === 90))
        }
        const composerBox = await composer.boundingBox()
        assert.ok(composerBox && composerBox.y + composerBox.height <= 850, 'Composer remains visible')
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), 'No horizontal overflow')
        console.log(`${width}px: signed-in live fixed plan reached exact unsaved review`)
      } catch (error) {
        console.error(`${width}px alerts:`, await page.getByRole('alert').allTextContents().catch(() => []))
        console.error(`${width}px status:`, await page.getByRole('status').allTextContents().catch(() => []))
        throw error
      } finally {
        if (userId && process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY) {
          const key = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
          const response = await fetch(`${authBase}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } })
          if (!response.ok) console.error(`Local test-user cleanup failed: ${response.status}`)
        }
        await context.close()
      }
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
