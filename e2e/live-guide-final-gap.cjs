const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Local app only')
if (!process.env.TM_SMOKE_EMAIL || !process.env.TM_SMOKE_PASSWORD) throw new Error('Set test-account credentials in the process environment')
const outputDir = path.join(__dirname, '.artifacts')
fs.mkdirSync(outputDir, { recursive: true })
const reportPath = path.join(outputDir, 'live-guide-final-gap.json')
const report = { createdAt: new Date().toISOString(), base, cases: [] }

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const login = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const loginPage = await login.newPage()
    await loginPage.goto(`${base}/login`)
    await loginPage.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await loginPage.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await loginPage.getByRole('button', { name: 'Sign in', exact: true }).click()
    await loginPage.waitForURL(`${base}/`)
    const state = await login.storageState()
    await login.close()

    for (const name of process.env.TM_CASE ? [process.env.TM_CASE] : ['guided-complete', 'late-start-plan']) {
      const context = await browser.newContext({ storageState: state, viewport: { width: 390, height: 844 } })
      const page = await context.newPage()
      page.setDefaultTimeout(30000)
      const result = { name, passed: false, steps: [], api: [] }
      report.cases.push(result)
      page.on('response', async response => {
        const endpoint = new URL(response.url()).pathname
        if (!endpoint.startsWith('/api/ai/') || response.request().method() !== 'POST') return
        result.api.push({ endpoint, status: response.status(), body: await response.json().catch(() => null) })
      })
      async function capture(label) {
        const text = await page.locator('main').innerText()
        result.steps.push({ label, text: text.slice(-2600), alerts: await page.getByRole('alert').allTextContents() })
        await page.screenshot({ path: path.join(outputDir, `guide-final-${name}-${result.steps.length}.png`), fullPage: true })
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
      }
      async function send(message) {
        const response = page.waitForResponse(value => new URL(value.url()).pathname === '/api/ai/planning-context' && value.request().method() === 'POST', { timeout: 60000 })
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        await response
      }
      try {
        await page.goto(`${base}/ai-guide`)
        if (name === 'guided-complete') {
          await page.getByRole('button', { name: 'Choose with me', exact: true }).click()
          await send('dublin for 2 days from 29 October to 30 October')
          await page.getByRole('button', { name: /Dublin, Ireland/i }).first().click()
          await page.getByRole('button', { name: 'Find places', exact: true }).click()
          const firstChoice = page.getByRole('button', { name: 'Include in preview', exact: true }).first()
          const firstName = await firstChoice.locator('xpath=ancestor::article').locator('p.font-semibold').first().innerText()
          await firstChoice.click()
          await send('actually can i have a cafe too?')
          await page.getByRole('button', { name: 'Cafes', exact: true }).click()
          const secondChoice = page.getByRole('button', { name: 'Include in preview', exact: true }).first()
          const secondName = await secondChoice.locator('xpath=ancestor::article').locator('p.font-semibold').first().innerText()
          await secondChoice.click()
          assert.notEqual(firstName, secondName)
          result.selectedPlaces = [firstName, secondName]
          await page.getByRole('button', { name: 'Schedule selected places in Plan', exact: true }).click()
          await page.getByRole('button', { name: 'Suggest day plan', exact: true }).click()
          await page.getByText(/Unsaved preview · 2026-10-29/).waitFor({ timeout: 60000 })
          await page.getByRole('button', { name: 'Add this day to trip preview', exact: true }).click()
          await page.getByRole('button', { name: 'Continue in Guide', exact: true }).click()
          await page.getByRole('status').filter({ hasText: /selected places still need a day plan/i }).waitFor()
          await capture('day-one-blocked-review')
          await page.getByRole('group', { name: 'Choose a planning day' }).getByRole('button', { name: /Day 2/ }).click()
          await page.getByRole('button', { name: 'Schedule selected places in Plan', exact: true }).click()
          await page.getByRole('button', { name: 'Suggest day plan', exact: true }).click()
          await page.getByText(/Unsaved preview · 2026-10-30/).waitFor({ timeout: 60000 })
          await page.getByRole('button', { name: 'Add this day to trip preview', exact: true }).click()
          await page.getByRole('button', { name: 'Continue in Guide', exact: true }).click()
          const review = page.getByRole('region', { name: 'Confirm new trip' })
          await review.waitFor({ timeout: 30000 })
          await review.getByRole('button', { name: 'Prepare final review', exact: true }).click()
          await review.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 60000 })
          const reviewedStops = await review.locator('ol li').allTextContents()
          assert.equal(reviewedStops.length, 2, 'Expected both selected places in the exact review')
          assert(reviewedStops.some(stop => stop.includes(firstName) && stop.includes('2026-10-29')), 'Day 1 place missing from exact review')
          assert(reviewedStops.some(stop => stop.includes(secondName) && stop.includes('2026-10-30')), 'Day 2 cafe missing from exact review')
          result.reviewedStops = reviewedStops
          await capture('both-places-in-unsaved-review')
        } else {
          await send('Florence Italy 8 June 2027 for one day. Start after 11 am, two art sights.')
          const destinationChoice = page.getByRole('button', { name: /Florence, Italy/i }).first()
          if (await destinationChoice.isVisible().catch(() => false)) await destinationChoice.click()
          const balanced = page.getByRole('button', { name: 'Balanced (4 km)', exact: true })
          await balanced.waitFor()
          await balanced.click()
          const review = page.getByRole('region', { name: 'Confirm new trip' })
          await review.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 90000 })
          const reviewedStops = await review.locator('ol li').allTextContents()
          assert(reviewedStops.length > 0, 'No scheduled visits appeared in the exact review')
          const times = reviewedStops.map(stop => /\b(\d{2}:\d{2})\b/.exec(stop)?.[1])
          assert(times.every(time => time && time >= '11:00'), `A visit begins before 11:00: ${times.join(', ')}`)
          result.reviewedStops = reviewedStops
          result.startTimes = times
          await capture('after-eleven-exact-review')
        }
        assert(!result.api.some(item => item.endpoint.endsWith('/apply')), 'A trip was saved unexpectedly')
        result.passed = true
        console.log(`${name}: PASS`)
      } catch (error) {
        result.error = error.message.slice(0, 1000)
        await capture('failure').catch(() => undefined)
        console.log(`${name}: FAIL ${result.error.split('\n')[0]}`)
      } finally {
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
        await context.close()
      }
    }
  } finally { await browser.close() }
  if (report.cases.some(item => !item.passed)) process.exitCode = 1
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
