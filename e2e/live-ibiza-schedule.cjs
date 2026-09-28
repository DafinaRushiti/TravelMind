const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const report = { realAi: true, tripCreated: false, passed: false, planningFailures: [] }
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(60000)
    page.on('request', request => { if (request.url().endsWith('/api/ai/new-trip/day-preview')) { const input = request.postDataJSON(); report.dayInputs ??= []; report.dayInputs.push({ preferences: input.preferences, constraints: input.constraints, count: input.place_ids.length }); console.log(JSON.stringify(report.dayInputs.at(-1))) } })
    page.on('response', async response => {
      if (response.url().endsWith('/api/ai/new-trip/day-preview')) { const data = await response.json(); report.days ??= []; report.days.push({ status: response.status(), date: data.preview?.day_date, provisional: data.preview?.provisional_schedule, count: data.preview?.items?.length, error: data.error }); fs.writeFileSync(path.join(__dirname, '.artifacts/live-ibiza-schedule-progress.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report.days.at(-1))) }
      if (response.url().includes('/api/ai/new-trip/') && !response.ok()) report.planningFailures.push({ endpoint: new URL(response.url()).pathname, status: response.status(), error: (await response.json().catch(() => null))?.error })
    })
    await page.goto('http://localhost:5173/login')
    await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await page.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL('http://localhost:5173/')
    await page.goto('http://localhost:5173/ai-guide')
    await page.getByRole('button', { name: 'Plan for me', exact: true }).click()
    async function send(message) {
      const pending = page.waitForResponse(r => r.url().endsWith('/api/ai/planning-context'))
      await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      const response = await pending; assert.equal(response.status(), 200); report.briefs ??= []; report.briefs.push(await response.json()); console.log(JSON.stringify(report.briefs.at(-1)))
    }
    await send('im going to ibiza from 22.12.2026-25.12.2026, plan a trip for me')
    const question = 'What would you like to see or eat? You can also say surprise me.'
    await page.getByText(question, { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Balanced (4 km)', exact: true }).count(), 0)
    await send('surprise me')
    await page.getByRole('button', { name: 'Balanced (4 km)', exact: true }).waitFor()
    assert.equal(await page.getByText(question, { exact: true }).count(), 1)
    assert.equal(await page.getByText('surprise me', { exact: true }).count(), 1)
    const transcript = await page.getByRole('region', { name: 'AI Guide conversation' }).textContent()
    assert(transcript.indexOf(question) < transcript.lastIndexOf('surprise me'), 'Interest question must remain before its answer')
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
    }
    const selection = page.waitForResponse(r => r.url().endsWith('/api/ai/new-trip/select-places'), { timeout: 120000 }).catch(error => error)
    await page.getByRole('button', { name: 'Balanced (4 km)', exact: true }).click()
    const response = await selection
    if (response instanceof Error) throw response
    report.selectionStatus = response.status()
    await Promise.race([page.getByRole('heading', { name: 'Review before saving', exact: true }).waitFor({ timeout: 240000 }), page.getByRole('alert').first().waitFor({ timeout: 240000 }).then(() => { throw new Error('Invalid day schedule reproduced') })])
    assert.equal(report.days?.length, 4, 'Every trip day must reach a verified preview')
    assert(report.days.every(day => day.status === 200), 'No day may fail while the trip appears ready')
    report.passed = true
    console.log('Real Ibiza interests then walking buttons: PASS; selection status ' + response.status())
  } catch (error) { report.error = error.message; process.exitCode = 1 }
  finally {
    fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
    fs.writeFileSync(path.join(__dirname, '.artifacts/live-ibiza-schedule-report.json'), JSON.stringify(report, null, 2))
    await browser.close()
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
