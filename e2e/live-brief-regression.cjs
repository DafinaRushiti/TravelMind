const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const { extractPlanningContext } = require('../server/dist/services/planning-context-service')
const year = new Date().getUTCFullYear()
const scenarios = [
  ['tirana-original', 'hey i wanna go to tirana from 30 october to 01 november this year, can u plan for me', `${year}-10-30`, `${year}-11-01`],
  ['month-first', 'Plan Tirana from October 30 to November 1 this year', `${year}-10-30`, `${year}-11-01`],
  ['explicit-year', `Tirana from 30 October to 1 November ${year}`, `${year}-10-30`, `${year}-11-01`],
  ['new-year', 'Vienna from 30 December to 2 January this year', `${year}-12-30`, `${year + 1}-01-02`],
  ['next-year', 'Munich from 10 March to 12 March next year', `${year + 1}-03-10`, `${year + 1}-03-12`],
]
async function run() {
  if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) throw new Error('Configure the backend OpenRouter key and model first.')
  const results = []
  for (const [name, message, start, end] of scenarios) {
    try {
      const first = await extractPlanningContext(message)
      assert.equal(first.context.start_date, start)
      assert.equal(first.context.end_date, end)
      assert.ok(!first.questions.some(question => question.startsWith('When does')))
      const followUp = await extractPlanningContext('what do u mean, i told u', first.context)
      assert.equal(followUp.context.start_date, start)
      assert.equal(followUp.context.end_date, end)
      const walking = await extractPlanningContext('less walking please', followUp.context)
      assert.equal(walking.context.start_date, start)
      assert.equal(walking.context.end_date, end)
      assert.equal(walking.context.max_walking_km, 2.5)
      results.push({ name, passed: true, start, end })
    } catch (error) { results.push({ name, passed: false, error: error.message }) }
    console.log(`${name}: ${results.at(-1).passed ? 'PASS' : 'FAIL'}`)
  }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-brief-report.json'), JSON.stringify({ realAi: true, model: process.env.OPENROUTER_MODEL, createdAt: new Date().toISOString(), scope: 'Real planning service and OpenRouter; no browser, Supabase writes, places or routing', results }, null, 2))
  if (results.some(result => !result.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
