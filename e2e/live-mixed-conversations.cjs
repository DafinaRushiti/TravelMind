const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
if (process.env.TRACE_MIXED_AI === '1') {
  const provider = require('../server/dist/services/ai-provider-request')
  const original = provider.fetchAiProvider
  provider.fetchAiProvider = async options => {
    const response = await original(options)
    const body = await response.clone().json().catch(() => null)
    console.log(JSON.stringify({ status: response.status, modelContent: body?.choices?.[0]?.message?.content?.slice(0, 1800) }))
    return response
  }
}
const { extractPlanningContext } = require('../server/dist/services/planning-context-service')

const cases = [
  {
    name: 'clarification-preserves-known-dates',
    turns: ['Tirana Albania from 30 October to 1 November 2027, museums and food', 'What do you mean? I already told you my dates.'],
    check: (result, questions) => {
      assert.equal(result.start_date, '2027-10-30')
      assert.equal(result.end_date, '2027-11-01')
      assert(!questions.some(question => /when does your trip start/i.test(question)))
    },
  },
  {
    name: 'destination-correction-preserves-other-facts',
    turns: ['Paris France from 20 May to 22 May 2027, four stops per day, walking up to 3 km', 'Actually Lyon France instead of Paris, same dates and walking.'],
    check: result => {
      assert.match(result.destination, /lyon/i)
      assert.equal(result.start_date, '2027-05-20')
      assert.equal(result.end_date, '2027-05-22')
      assert.equal(result.stops_per_day, 4)
      assert.equal(result.max_walking_km, 3)
    },
  },
  {
    name: 'whole-trip-count-is-not-per-day',
    turns: ['Rome Italy from 20 May to 22 May 2027. Six stops in total across the whole three-day trip, not six each day. Museums and restaurants.'],
    check: (result, questions) => {
      assert.equal(result.start_date, '2027-05-20')
      assert.equal(result.end_date, '2027-05-22')
      assert.equal(result.stops_per_day ?? null, null)
      assert.equal(result.total_stops, 6)
      assert.match(questions.join(' '), /split/i)
    },
  },
  {
    name: 'whole-trip-even-distribution',
    turns: ['Rome Italy 20 May to 22 May 2027. Six stops total for the trip, split evenly across all three days. Museums and restaurants.'],
    check: result => { assert.equal(result.total_stops, 6); assert.equal(result.stops_per_day, 2) },
  },
  {
    name: 'per-day-six-remains-daily',
    turns: ['Rome Italy 20 May to 22 May 2027. Six stops each day, museums and restaurants.'],
    check: result => { assert.equal(result.total_stops ?? null, null); assert.equal(result.stops_per_day, 6) },
  },
  {
    name: 'daily-to-total-correction',
    turns: ['Rome Italy 20 May to 22 May 2027. Seven stops per day, museums.', 'Actually six stops total for the whole trip, not six stops each day.'],
    check: (result, questions) => { assert.equal(result.total_stops, 6); assert.equal(result.stops_per_day, null); assert.match(questions.join(' '), /split/i) },
  },
  {
    name: 'total-clarification-follow-up',
    turns: ['Rome Italy 20 May to 22 May 2027. Six stops total, museums.', 'Two per day please.'],
    check: (result, questions) => { assert.equal(result.stops_per_day, 2); assert(!questions.some(question => /split/i.test(question))) },
  },
  {
    name: 'no-dates-does-not-create-a-schedule',
    turns: ['I am thinking of visiting Vienna Austria. I like art and cafes but I have not decided when.'],
    check: (result, questions) => {
      assert.equal(result.start_date, null)
      assert.equal(result.end_date, null)
      assert(questions.some(question => /when does your trip start/i.test(question)))
    },
  },
  {
    name: 'surprise-follow-up-preserves-specified-trip',
    turns: ['Tokyo Japan from 1 October to 5 October 2027, less walking please', 'Surprise me, but no bookings or hotel.'],
    check: result => {
      assert.equal(result.start_date, '2027-10-01')
      assert.equal(result.end_date, '2027-10-05')
      assert.equal(result.max_walking_km, 2.5)
      assert.equal(result.commitments.length, 0)
    },
  },
  {
    name: 'exact-one-day-mix-with-embedded-walking',
    turns: ['Plan a one-day trip to Pristina, Kosovo on 15 May 2027. Exactly three stops: breakfast at 08:30, one sight, and dinner at 18:00. Balanced walking. No hotel or bookings.'],
    check: result => {
      assert.equal(result.start_date, '2027-05-15')
      assert.equal(result.end_date, '2027-05-15')
      assert.equal(result.stops_per_day, 3)
      assert.equal(result.max_walking_km, 4)
      assert.match(result.interests.join(' '), /08:30|8:30/)
      assert.match(result.interests.join(' '), /18:00|6\s?pm/i)
      assert.match(result.interests.join(' '), /sight/i)
      assert.equal(result.commitments.length, 0)
    },
  },
  {
    name: 'written-count-correction',
    turns: ['Paris on 20 May 2027 for one day, five stops with museums and food', 'Actually exactly three stops, please. Balanced walking.'],
    check: result => {
      assert.equal(result.stops_per_day, 3)
      assert.equal(result.max_walking_km, 4)
      assert.equal(result.start_date, '2027-05-20')
      assert.equal(result.end_date, '2027-05-20')
    },
  },
  {
    name: 'dense-paris-request',
    turns: ['Paris from 3 June to 5 June 2027, seven places a day, breakfast and dinner and coffee at 3pm, less walking please'],
    check: result => {
      assert.equal(result.start_date, '2027-06-03')
      assert.equal(result.end_date, '2027-06-05')
      assert.equal(result.stops_per_day, 7)
      assert.equal(result.max_walking_km, 2.5)
      assert.match(result.interests.join(' ').toLowerCase(), /breakfast/)
      assert.match(result.interests.join(' ').toLowerCase(), /dinner/)
      assert.match(result.interests.join(' ').toLowerCase(), /coffee|cafe/)
      assert.match(result.interests.join(' ').toLowerCase(), /3\s?pm|15:00/, 'coffee time must remain available for scheduling')
    },
  },
  {
    name: 'berlin-count-and-walk-correction',
    turns: ['Berlin Germany from 11 May to 13 May 2027, five stops each day, museums and parks', 'Actually make it four stops each day and walking up to 2 km'],
    check: result => {
      assert.equal(result.start_date, '2027-05-11')
      assert.equal(result.end_date, '2027-05-13')
      assert.equal(result.stops_per_day, 4)
      assert.equal(result.max_walking_km, 2)
      assert.match(result.interests.join(' ').toLowerCase(), /museum|park/)
    },
  },
  {
    name: 'munich-details-in-second-message',
    turns: ["I'm going to Munich Germany", 'From 30 August to 1 September 2027, three days, cafes and shopping'],
    check: result => {
      assert.match(result.destination ?? '', /munich/i)
      assert.equal(result.start_date, '2027-08-30')
      assert.equal(result.end_date, '2027-09-01')
      assert.equal(result.duration_days, 3)
    },
  },
  {
    name: 'tokyo-walk-change',
    turns: ['Tokyo Japan from 1 October to 5 October 2027, little walking and shopping', 'Actually I can do more walking'],
    check: result => {
      assert.equal(result.start_date, '2027-10-01')
      assert.equal(result.end_date, '2027-10-05')
      assert.equal(result.max_walking_km, 6)
      assert.match(result.interests.join(' ').toLowerCase(), /shop/)
    },
  },
  {
    name: 'impossible-date-clarification',
    turns: ['Prizren Kosovo from 31 September to 2 October 2027'],
    check: (result, questions) => {
      assert.equal(result.start_date, null)
      assert.match(questions.join(' ').toLowerCase(), /date/)
    },
  },
]

async function run() {
  assert.ok(process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_MODEL, 'Configure live AI first')
  const results = []
  for (const scenario of cases.filter(item => !process.env.MIXED_ONLY || item.name === process.env.MIXED_ONLY)) {
    let context
    let questions = []
    try {
      for (const message of scenario.turns) {
        const result = await extractPlanningContext(message, context)
        context = result.context
        questions = result.questions
      }
      scenario.check(context, questions)
      results.push({ name: scenario.name, passed: true, turnCount: scenario.turns.length })
    } catch (error) {
      results.push({ name: scenario.name, passed: false, turnCount: scenario.turns.length, error: error.message, actual: context ? { destination: context.destination, start_date: context.start_date, end_date: context.end_date, stops_per_day: context.stops_per_day, total_stops: context.total_stops, max_walking_km: context.max_walking_km, interests: context.interests } : null })
    }
    console.log(`${scenario.name}: ${results.at(-1).passed ? 'PASS' : 'FAIL'}`)
  }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-mixed-conversations-report.json'), JSON.stringify({ realAi: true, createdAt: new Date().toISOString(), results }, null, 2))
  if (results.some(result => !result.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
