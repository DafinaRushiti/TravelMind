const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const artifacts = path.join(__dirname, '.artifacts')
const browserOnly = process.argv.includes('--browser-only')
const contractsOnly = process.argv.includes('--contracts-only')
if (browserOnly && contractsOnly) throw new Error('Choose only one suite filter.')
const steps = [
  ...(!browserOnly ? [
    ['client contracts', ['node_modules/jest/bin/jest.js', '--config', 'client/jest.config.cjs', '--runInBand']],
    ['server contracts', ['node_modules/jest/bin/jest.js', '--config', 'server/jest.config.cjs', '--runInBand']],
  ] : []),
  ...(!contractsOnly ? ['workspace-conversation', 'origin-flow', 'planning-review', 'guide-clarity', 'guided-day-spread', 'language-switch', 'ui-refinement', 'directions-recovery', 'journey-recovery', 'inline-journey', 'saved-day-mixed-plan', 'trip-day-management', 'proposal-recovery'].map(name => [name, [`e2e/${name}.cjs`]]) : []),
  ...(!contractsOnly ? [['saved-day-mixed-preview', ['e2e/saved-day-mixed-plan.cjs', '--preview-only']]] : []),
  ...(!contractsOnly ? [['saved-day-mixed-active', ['e2e/saved-day-mixed-plan.cjs', '--active-journey']]] : []),
]
function execute(label, args) {
  return new Promise(resolve => {
    const started = Date.now()
    console.log(`\nRunning ${label}`)
    const child = spawn(process.execPath, args, { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    const log = fs.createWriteStream(path.join(artifacts, `${label.replaceAll(' ', '-')}.log`))
    child.stdout.on('data', data => log.write(data))
    child.stderr.on('data', data => log.write(data))
    const timer = setTimeout(() => child.kill(), 240000)
    child.on('error', error => log.write(`${error.message}\n`))
    child.on('close', code => {
      clearTimeout(timer); log.end()
      console.log(`${label}: ${code === 0 ? 'PASS' : 'FAIL'} (see e2e/.artifacts/${label.replaceAll(' ', '-')}.log)`)
      resolve({ name: label, passed: code === 0, exitCode: code, durationMs: Date.now() - started })
    })
  })
}
async function run() {
  fs.mkdirSync(artifacts, { recursive: true })
  const results = []
  for (const [name, args] of steps) results.push(await execute(name, args))
  const report = browserOnly ? 'regression-browser-report.json' : contractsOnly ? 'regression-contracts-report.json' : 'regression-report.json'
  fs.writeFileSync(path.join(artifacts, report), JSON.stringify({ createdAt: new Date().toISOString(), scope: browserOnly ? 'browser' : contractsOnly ? 'contracts' : 'complete', mode: 'mocked providers and local contracts; no live provider or database verification', results }, null, 2))
  console.table(results)
  if (results.some(result => !result.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error); process.exitCode = 1 })
