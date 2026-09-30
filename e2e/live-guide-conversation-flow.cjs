const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Local app only')
const outputDir = path.join(__dirname, '.artifacts')
fs.mkdirSync(outputDir, { recursive: true })
const reportPath = path.join(outputDir, process.env.TM_REPORT_NAME || 'live-guide-conversation-flow.json')
const report = { createdAt: new Date().toISOString(), browser: 'Edge', viewport: { width: 390, height: 844 }, conversations: [] }

async function run() {
  if (!process.env.TM_SMOKE_EMAIL || !process.env.TM_SMOKE_PASSWORD) throw new Error('Set TM_SMOKE_EMAIL and TM_SMOKE_PASSWORD')
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const login = await browser.newContext({ viewport: report.viewport })
    const loginPage = await login.newPage()
    await loginPage.goto(base + '/login')
    await loginPage.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await loginPage.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await loginPage.getByRole('button', { name: 'Sign in', exact: true }).click()
    await loginPage.waitForURL(base + '/')
    const state = await login.storageState()
    await login.close()

    for (const name of ['ordinary-plan', 'place-correction', 'casual-counts', 'interruptions', 'guided-choice'].filter(value => !process.env.TM_CONVERSATIONS || process.env.TM_CONVERSATIONS.split(',').includes(value))) {
      const context = await browser.newContext({ storageState: state, viewport: report.viewport })
      const page = await context.newPage()
      page.setDefaultTimeout(25000)
      page.on('dialog', dialog => dialog.accept())
      const conversation = { name, steps: [], pageErrors: [], verdict: 'not_reviewed', observations: [] }
      report.conversations.push(conversation)
      page.on('pageerror', error => conversation.pageErrors.push(error.message))
      const api = []
      page.on('response', async response => {
        const endpoint = new URL(response.url()).pathname
        if (!endpoint.startsWith('/api/ai/') || response.request().method() !== 'POST') return
        api.push({ endpoint, status: response.status(), body: await response.json().catch(() => null) })
      })
      async function snapshot(label) {
        await page.waitForTimeout(2000)
        const body = await page.locator('main').innerText().catch(() => '')
        const step = { label, url: page.url(), text: body.slice(-2400), api: api.splice(0), alerts: await page.getByRole('alert').allTextContents() }
        conversation.steps.push(step)
        await page.screenshot({ path: path.join(outputDir, `chat-${name}-${conversation.steps.length}.png`), fullPage: true })
        console.log(`${name}/${label}: ${step.api.map(item => item.endpoint.split('/').at(-1) + ':' + item.status).join(',') || 'UI'} ${JSON.stringify(step.text.slice(-180))}`)
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
        return step
      }
      async function send(message) {
        const expectsRequest = !/^what do you mean\?$/i.test(message)
        const completed = expectsRequest ? page.waitForResponse(response => {
          const endpoint = new URL(response.url()).pathname
          return (endpoint === '/api/ai/planning-context' || endpoint === '/api/ai/chat') && response.request().method() === 'POST'
        }, { timeout: 60000 }).catch(() => null) : null
        await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(message)
        await page.getByRole('button', { name: 'Send', exact: true }).click()
        if (completed) await completed
        return snapshot(message)
      }
      try {
        await page.goto(base + '/ai-guide')
        if (name === 'ordinary-plan') {
          await send('hey, i wanna go to milan italy')
          const milan = page.getByRole('button', { name: /Milan, Italy/i }).first()
          if (await milan.isVisible().catch(() => false)) { await milan.click(); await snapshot('selected-milan') }
          await send('from first October to 3rd October')
          if (await milan.isVisible().catch(() => false)) { await milan.click(); await snapshot('verified-milan-after-dates') }
          await send('i like art and coffee, less walking please')
          const automatic = page.getByRole('button', { name: 'Plan for me', exact: true })
          if (await automatic.isVisible().catch(() => false)) { await automatic.click(); await snapshot('plan-for-me') }
          await page.getByRole('heading', { name: 'Review before saving', exact: true }).waitFor({ timeout: 90000 }).catch(() => undefined)
          await page.getByRole('button', { name: 'Confirm and create trip', exact: true }).waitFor({ timeout: 60000 }).catch(() => undefined)
          await snapshot('unsaved-review')
        } else if (name === 'place-correction') {
          await send('im going to france next week')
          const paris = page.getByRole('button', { name: /Paris, France/i }).first()
          if (await paris.isVisible().catch(() => false)) { await paris.click(); await snapshot('selected-paris') }
          else {
            await send('Paris, France')
            const suggestedParis = page.getByRole('button', { name: /Paris, France/i }).first()
            if (await suggestedParis.isVisible().catch(() => false)) { await suggestedParis.click(); await snapshot('selected-paris') }
          }
          await send('1 October to 2 October')
          const datedParis = page.getByRole('button', { name: /Paris, France/i }).first()
          if (await datedParis.isVisible().catch(() => false)) { await datedParis.click(); await snapshot('verified-paris-after-dates') }
          await send('actually dublin ireland')
          const dublin = page.getByRole('button', { name: /Dublin, Ireland/i }).first()
          if (await dublin.isVisible().catch(() => false)) { await dublin.click(); await snapshot('selected-dublin-after-correction') }
          const destinationSummary = page.getByText(/Destination checked:|Selected destination:/).first()
          if (await destinationSummary.isVisible().catch(() => false)) {
            await destinationSummary.click()
            const change = page.getByRole('button', { name: 'Change place', exact: true })
            if (await change.isVisible().catch(() => false)) { await change.click(); await snapshot('change-place') }
            else conversation.observations.push('Change place control was not visible after expanding destination')
          }
        } else if (name === 'casual-counts') {
          await send('im going to barcelon spain 15 to 17 may 2027. two sights on day one, food and art on day two, relaxed pace. plan it for me')
          const barcelona = page.getByRole('button', { name: /Barcelona, Spain/i }).first()
          if (await barcelona.isVisible().catch(() => false)) { await barcelona.click(); await snapshot('selected-barcelona') }
          await page.getByRole('button', { name: 'Start over', exact: true }).click()
          await snapshot('start-over')
          await send('Barcelona Spain 15 to 17 May 2027')
          const datedBarcelona = page.getByRole('button', { name: /Barcelona, Spain/i }).first()
          if (await datedBarcelona.isVisible().catch(() => false)) { await datedBarcelona.click(); await snapshot('selected-dated-barcelona') }
          await send('six stops total across three days')
          await send('two per day')
          await page.getByRole('button', { name: 'Start over', exact: true }).click()
          await send('i want to go somewhere nice idk lol')
        } else if (name === 'interruptions') {
          await send('Paris France from 1 October to 2 October 2026, art and cafes')
          await send('what do you mean?')
          await send('what is Paris known for?')
          await send('next month')
          await send('2 October to 3 October')
          await send('sorry, I meant 3 October to 4 October')
          await send('start over')
          await snapshot('after-typed-start-over')
        } else {
          await page.getByRole('button', { name: 'Choose with me', exact: true }).click()
          await send('dublin for 2 days from 29 October to 30 October')
          const city = page.getByRole('button', { name: /Dublin, Ireland/i }).first()
          if (await city.isVisible().catch(() => false)) { await city.click(); await snapshot('selected-dublin') }
          else conversation.observations.push('Dublin, Ireland choice was not visible')
          const find = page.getByRole('button', { name: 'Find places', exact: true })
          if (await find.isVisible().catch(() => false)) {
            await find.click(); await snapshot('found-places')
            const include = page.getByRole('button', { name: 'Include in preview', exact: true })
            if (await include.count()) { await include.first().click(); await snapshot('included-place') }
            await send('actually can i have a cafe too?')
            await page.getByRole('button', { name: 'Cafes', exact: true }).click()
            await snapshot('found-cafes')
            const more = page.getByRole('button', { name: 'Include in preview', exact: true })
            if (await more.count()) { await more.first().click(); await snapshot('included-cafe') }
          }
          const plan = page.getByRole('button', { name: 'Schedule selected places in Plan', exact: true })
          if (await plan.isVisible().catch(() => false)) {
            await plan.click(); await snapshot('plan-selected')
            await page.getByRole('button', { name: 'Suggest day plan', exact: true }).click()
            await page.getByText(/Unsaved preview/).first().waitFor({ timeout: 60000 })
            await snapshot('unsaved-day')
            await page.getByRole('button', { name: 'Add this day to trip preview', exact: true }).click()
            await page.getByRole('button', { name: 'Continue in Guide', exact: true }).click()
            await page.getByRole('status').filter({ hasText: /selected places still need a day plan/i }).waitFor({ timeout: 25000 })
            if (await page.getByRole('button', { name: 'Confirm and create trip', exact: true }).count()) throw new Error('Final confirmation appeared while a selected place was unscheduled')
            await snapshot('review-blocked-with-unscheduled-place')
          }
        }
        conversation.transportOk = conversation.pageErrors.length === 0 && conversation.steps.every(step => step.api.every(item => item.status < 400))
      } catch (error) {
        conversation.transportOk = false
        conversation.error = error.message.slice(0, 700)
        console.log(`${name}: ERROR ${conversation.error.split('\n')[0]}`)
      } finally {
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
        await context.close()
      }
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
