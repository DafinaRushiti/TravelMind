const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const { resolveRequestedPlaceMix } = require('../server/dist/services/requested-place-mix-service')
const scenarios = [
  { text: 'separately listed visits', interests: ['cafe at 10:00', 'cafe at 15:30', 'sight', 'sight'], count: 4, expected: { meals: 0, cafes: 2, sights: 2 } },
  { text: 'one cafe, two sights, breakfast and dinner', count: 5, expected: { meals: 2, cafes: 1, sights: 2 } },
  { text: '2 food places 1 coffe and 2 sights', count: 5, expected: { meals: 2, cafes: 1, sights: 2 } },
  { text: 'breakfast at 08:30, one sight and dinner at 18:00', count: 3, expected: { meals: 2, cafes: 0, sights: 1 } },
  { text: 'two cafes at 10:00 and 15:30, two sights, no restaurants or meals', count: 4, expected: { meals: 0, cafes: 2, sights: 2 } },
  { text: 'one lunch and three sightseeing stops, no coffee', count: 4, expected: { meals: 1, cafes: 0, sights: 3 } },
  { text: 'art and architecture', count: 3, expected: null },
  { text: 'five places including one coffee, surprise me for the rest', count: 5, expected: null },
]
async function run() {
  const results = []
  for (const scenario of scenarios) {
    try {
      const mix = await resolveRequestedPlaceMix(scenario.interests || [scenario.text], scenario.count)
      assert.deepEqual(mix, scenario.expected)
      results.push({ request: scenario.text, passed: true, mix })
    } catch (error) { results.push({ request: scenario.text, passed: false, error: error.message }) }
    console.log(`${scenario.text}: ${results.at(-1).passed ? 'PASS' : 'FAIL'}`)
  }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-role-mix-report.json'), JSON.stringify({ realAi: true, results }, null, 2))
  if (results.some(r => !r.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
