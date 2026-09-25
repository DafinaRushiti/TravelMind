const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')

const base = process.env.TRAVELMIND_BROWSER_URL || 'http://host.docker.internal:5173'
const authBase = process.env.TRAVELMIND_LOCAL_AUTH_URL || 'http://host.docker.internal:54321'
if (!['localhost', '127.0.0.1', 'host.docker.internal'].includes(new URL(base).hostname)) {
  throw new Error('The browser smoke script only runs against a local app.')
}
if (!['localhost', '127.0.0.1', 'host.docker.internal'].includes(new URL(authBase).hostname)) throw new Error('Local auth only.')

async function run() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } })
  const page = await context.newPage()
  const errors = []
  const accessibility = []
  let userId
  page.on('pageerror', error => errors.push(error.message))
  try {
    for (const width of [360, 768, 1365]) {
      await page.setViewportSize({ width, height: 850 })
      for (const path of ['/login', '/register']) {
        await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
        await page.getByRole('heading', { level: 1 }).waitFor()
        const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth)
        assert.ok(documentWidth <= width + 2, `${width}px ${path}: horizontal overflow`)
        if (width !== 768) {
          await page.addScriptTag({ path: axePath })
          const findings = await page.evaluate(async () => (await window.axe.run(document)).violations.map(rule => ({ id: rule.id, targets: rule.nodes.map(node => node.target.join(' ')) })))
          accessibility.push(...findings.map(finding => `${width}px ${path}: ${finding.id} ${finding.targets.join(', ')}`))
        }
        console.log(`${width}px ${path}: layout okay`)
      }
    }
    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto(`${base}/register`, { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Full name').fill('Browser Smoke')
    await page.getByLabel('Email address').fill(`browser-smoke-${Date.now()}@example.test`)
    await page.getByLabel('Password').fill('LocalBrowserSmoke123!')
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL(`${base}/`, { timeout: 15000 })
    userId = await page.evaluate(() => {
      const value = Object.values(localStorage).find(text => text.includes('access_token') && text.includes('"user"'))
      return value ? JSON.parse(value).user.id : null
    })

    const widths = [360, 768, 1365]
    const paths = ['/', '/trips', '/explore', '/saved', '/ai-guide', '/profile']
    for (const width of widths) {
      await page.setViewportSize({ width, height: 850 })
      for (const path of paths) {
        await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
        await page.locator('main').first().waitFor()
        await page.waitForTimeout(500)
        const audit = await page.evaluate(() => ({
          viewport: window.innerWidth,
          document: document.documentElement.scrollWidth,
          unnamedButtons: [...document.querySelectorAll('button:not([disabled])')]
            .filter(button => !button.getAttribute('aria-label') && !button.getAttribute('aria-labelledby') && !button.textContent.trim()).length,
          missingImageAlt: document.querySelectorAll('img:not([alt])').length,
        }))
        assert.ok(audit.document <= audit.viewport + 2, `${width}px ${path}: horizontal overflow ${JSON.stringify(audit)}`)
        assert.equal(audit.unnamedButtons, 0, `${width}px ${path}: unnamed buttons`)
        assert.equal(audit.missingImageAlt, 0, `${width}px ${path}: images without alt`)
        if (width !== 768) {
          await page.addScriptTag({ path: axePath })
          const findings = await page.evaluate(async () => (await window.axe.run(document)).violations.map(rule => ({ id: rule.id, targets: rule.nodes.map(node => node.target.join(' ')) })))
          accessibility.push(...findings.map(finding => `${width}px ${path}: ${finding.id} ${finding.targets.join(', ')}`))
        }
        if (process.env.TRAVELMIND_SCREENSHOTS === '1' && ['/', '/ai-guide'].includes(path) && [360, 1365].includes(width)) {
          fs.mkdirSync('e2e/.artifacts', { recursive: true })
          await page.screenshot({ path: `e2e/.artifacts/${path === '/' ? 'dashboard' : 'guide'}-${width}.png`, fullPage: true })
        }
        console.log(`${width}px ${path}: layout and basic names okay`)
      }
    }
    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('button', { name: 'Close menu', exact: true }).waitFor()
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Close menu')
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open menu')
    assert.deepEqual(errors, [], `Browser errors: ${errors.join('; ')}`)
    assert.deepEqual(accessibility, [], `Accessibility findings:\n${accessibility.join('\n')}`)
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
