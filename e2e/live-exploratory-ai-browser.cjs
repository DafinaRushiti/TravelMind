const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const base = process.env.TRAVELMIND_BROWSER_URL || 'http://localhost:5173'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Local browser app only')
const artifactDir = path.join(__dirname, '.artifacts')
fs.mkdirSync(artifactDir, { recursive: true })
const reportName = process.env.TM_REPORT_NAME || 'explore-matrix-results.json'
if (path.basename(reportName) !== reportName) throw new Error('Report name must be a filename')
const cases = [
  ['plan', 'barcelona-typo', ['im going to barcelon spain 15 to 17 may 2027. two sights on day one, food and art on day two, relaxed pace. plan it for me']],
  ['plan', 'clear-two-day', ['Barcelona Spain 15 to 16 May 2027. Two sights each day, relaxed pace, no hotel.']],
  ['plan', 'missing-dates', ['I want a food trip in Lisbon, can you plan it?']],
  ['plan', 'date-correction', ['Berlin Germany from 10 to 12 June 2027, museums.', 'Actually make it 11 to 13 June, same city.']],
  ['plan', 'country-correction', ['Paris France on 20 May 2027, art and coffee.', 'Sorry, Paris Texas USA, same date.']],
  ['plan', 'walking-limit', ['Pristina Kosovo 15 May 2027, three sights, no more than 2 km walking.']],
  ['plan', 'total-count', ['Rome Italy 20 to 22 May 2027. Six stops total across the trip, evenly split.']],
  ['plan', 'fixed-booking', ['Milan Italy 12 May 2027. I booked the Duomo at 10:00 for one hour. Add two more sights.']],
  ['plan', 'fixed-booking-missing-duration', ['Milan Italy on 12 May 2027 for one day. I have a Duomo ticket at 10:00.']],
  ['plan', 'infeasible', ['Paris France 20 May 2027. Ten sights in one day, no walking, start at noon and finish at 14:00.']],
  ['plan', 'food-only', ['Barcelona Spain 15 May 2027. Breakfast, lunch and dinner only. No monuments.']],
  ['choose', 'paris-sights', ['Paris France 20 May 2027, two sights and a cafe. Help me choose.']],
  ['choose', 'missing-city', ['I want to choose some castles and coffee places.']],
  ['choose', 'city-correction', ['Rome Italy on 20 May 2027, help me choose.', 'Actually Florence, same date.']],
  ['choose', 'vague-days', ['I will visit Lisbon for a weekend in May, help me choose places.']],
  ['choose', 'family', ['Berlin Germany 11 June 2027, family-friendly parks and museums, help me choose.']],
  ['choose', 'accessible-walking', ['Paris France 20 May 2027, low walking, cafes and art. Help me choose.']],
  ['choose', 'meals', ['Pristina Kosovo 15 May 2027, breakfast at 08:30 and dinner at 18:00, help me choose.']],
  ['choose', 'two-day', ['Barcelona Spain 15 to 16 May 2027, one sight and one cafe each day. Help me choose.']],
  ['choose', 'typo-city', ['im going to barcelon spain may 15 2027 help me choose two sights']],
  ['choose', 'impossible-date', ['Paris France 31 February 2027. Help me choose two museums.']],
  ['plan', 'slang-barcelona', ['hey i wanna go to Barcelona Spain 14 to 16 May 2027, kinda chill, tapas and museums']],
  ['plan', 'three-days-two-each', ['Plan Madrid Spain from 4 to 6 June 2027, exactly two places each day.']],
  ['plan', 'one-day-exact', ['One day in Vienna Austria on 7 June 2027. Two museums and lunch.']],
  ['plan', 'explicit-single-date-no-duration', ['I arrive in Dublin Ireland on 8 June 2027. Plan for me.']],
  ['plan', 'numeric-date-range', ['Plan Prague Czechia from 10.06.2027 to 12.06.2027, architecture.']],
  ['plan', 'cross-year', ['Plan Vienna Austria from 30 December 2027 to 2 January 2028, museums.']],
  ['plan', 'wrong-year-correction', ['Lisbon Portugal 4 to 6 July 2027, food.', 'Oops, July 2028 instead.']],
  ['plan', 'destination-change', ['Rome Italy 10 to 12 June 2027, art.', 'Make it Naples instead; keep dates and art.']],
  ['plan', 'more-walking', ['Munich Germany 8 June 2027 for one day. Four sights, I can walk 6 km.']],
  ['plan', 'less-walking', ['Amsterdam Netherlands 8 June 2027 for one day. Two museums, keep walking under 1 km.']],
  ['plan', 'kid-friendly', ['Copenhagen Denmark 8 to 10 June 2027 with a 7-year-old. Two kid-friendly things each day.']],
  ['plan', 'rainy-day', ['London UK 8 June 2027 for one day. Rainy-day museums and coffee, three stops.']],
  ['plan', 'no-food', ['Paris France 8 June 2027 for one day, three sights and no food stops.']],
  ['plan', 'vegetarian', ['Berlin Germany 8 June 2027 for one day. Art, parks and vegetarian lunch.']],
  ['plan', 'quiet-morning', ['Florence Italy 8 June 2027 for one day. Start after 11 am, two art sights.']],
  ['plan', 'fixed-time-missing-duration', ['Milan Italy 8 June 2027 for one day. Duomo ticket at 10:00, then two cafes.']],
  ['plan', 'same-place-repeat', ['Paris France 8 to 9 June 2027. See the Eiffel Tower on both days and add two sights each day.']],
  ['plan', 'ambiguous-nights', ['Barcelona Spain from 8 June 2027 for three nights. Plan my days.']],
  ['plan', 'zero-budget', ['Pristina Kosovo 8 June 2027 for one day. Free sights only, three stops.']],
  ['plan', 'gibberish', ['idk maybe somewhere warm next year lol']],
  ['choose', 'slang-barcelona', ['yo Barcelona Spain 14 to 16 May 2027, show me cool stuff, maybe tapas']],
  ['choose', 'one-day-exact', ['Vienna Austria 7 June 2027 for one day. Help me pick two museums and a cafe.']],
  ['choose', 'explicit-single-date-no-duration', ['I arrive in Dublin Ireland on 8 June 2027. Let me pick places.']],
  ['choose', 'numeric-date-range', ['Prague Czechia 10.06.2027 to 12.06.2027. Help me choose architecture.']],
  ['choose', 'cross-year', ['Vienna Austria 30 December 2027 to 2 January 2028. Help me choose museums.']],
  ['choose', 'wrong-year-correction', ['Lisbon Portugal 4 to 6 July 2027, food.', 'Oops, July 2028 instead.']],
  ['choose', 'destination-change', ['Rome Italy 10 to 12 June 2027, art.', 'Make it Naples instead; keep dates and art.']],
  ['choose', 'more-walking', ['Munich Germany 8 June 2027 for one day. Let me pick four sights, walking up to 6 km.']],
  ['choose', 'less-walking', ['Amsterdam Netherlands 8 June 2027 for one day. Two museums, walking under 1 km.']],
  ['choose', 'kid-friendly', ['Copenhagen Denmark 8 to 10 June 2027 with a 7-year-old. Help me pick family places.']],
  ['choose', 'rainy-day', ['London UK 8 June 2027 for one day. Help me choose indoor places if it rains.']],
  ['choose', 'no-food', ['Paris France 8 June 2027 for one day, show me three sights and no food.']],
  ['choose', 'vegetarian', ['Berlin Germany 8 June 2027 for one day. Choose art and vegetarian lunch with me.']],
  ['choose', 'quiet-morning', ['Florence Italy 8 June 2027 for one day. Help me choose two art sights after 11 am.']],
  ['choose', 'fixed-time-missing-duration', ['Milan Italy 8 June 2027 for one day. I have a Duomo ticket at 10:00, help me choose two cafes.']],
  ['choose', 'same-place-repeat', ['Paris France 8 to 9 June 2027. I want the Eiffel Tower both days, help me choose other sights.']],
  ['choose', 'ambiguous-nights', ['Barcelona Spain from 8 June 2027 for three nights. Let me choose places.']],
  ['choose', 'zero-budget', ['Pristina Kosovo 8 June 2027 for one day. Show me free sights only.']],
  ['choose', 'gibberish', ['idk maybe somewhere warm next year lol']],
  ['choose', 'city-question', ['Paris France 8 June 2027 for one day. Help me choose two sights.', 'Actually what is Paris known for?']],
]
if (cases.filter(item => item[0] === 'plan').length !== 31 || cases.filter(item => item[0] === 'choose').length !== 30) throw new Error('Expected 31 Plan and 30 Choose cases')

function reviewCase(entry) {
  const last = entry.turns.at(-1)
  if (!last) return ['No AI response captured']
  const issues = []
  if (last.apiStatus !== 200) issues.push(`Planning API returned ${last.apiStatus}`)
  if (last.alerts.length) issues.push(`UI alert: ${last.alerts.join(' | ')}`)
  const { context, questions = [] } = last.response || {}
  if (!context) return [...issues, 'No structured trip context returned']
  if (entry.name === 'impossible-date' && !/not a valid calendar date/i.test(questions.join(' '))) issues.push('Invalid date was not explained')
  if (entry.name === 'missing-city' && !questions.some(value => /which city|destination/i.test(value))) issues.push('Missing city was not requested')
  if (entry.name === 'total-count' && (context.total_stops !== 6 || context.stops_per_day !== 2)) issues.push('Six total stops were not split evenly')
  if (entry.name === 'barcelona-typo' && context.total_stops === 4) issues.push('Unrequested whole-trip count of four')
  if (entry.name === 'one-day-exact' && (!context.start_date || context.end_date !== context.start_date)) issues.push('Explicit one-day date was not retained')
  if (entry.name === 'explicit-single-date-no-duration' && !questions.some(value => /how many days|end/i.test(value))) issues.push('Missing trip duration was not clarified')
  if (entry.name === 'wrong-year-correction' && context.start_date?.slice(0, 4) !== '2028') issues.push('Corrected year was not retained')
  if (entry.name === 'destination-change' && !/naples/i.test(context.destination || '')) issues.push('Destination correction was not retained')
  if (entry.name === 'less-walking' && context.max_walking_km !== 1) issues.push('One-kilometer walking limit was not retained')
  if (entry.name === 'more-walking' && context.max_walking_km !== 6) issues.push('Six-kilometer walking limit was not retained')
  if (entry.name === 'no-food' && context.interests.some(value => /food|restaurant|cafe|lunch/i.test(value))) issues.push('Food interest added despite explicit exclusion')
  if (entry.name === 'same-place-repeat' && context.commitments?.length) issues.push('Repeated sightseeing place was treated as a fixed booking')
  if (entry.name === 'same-place-repeat' && entry.mode === 'plan' && context.stops_per_day !== 3) issues.push('Specified three stops per day were not retained')
  if (entry.name === 'fixed-booking' && !context.commitments?.some(item => item.place_name.toLowerCase().includes('duomo') && item.time === '10:00' && item.duration_minutes === 60)) issues.push('The stated Duomo ticket time or one-hour duration was not retained')
  if (entry.name === 'fixed-booking-missing-duration' && (!context.commitments?.some(item => item.place_name.toLowerCase().includes('duomo') && item.time === '10:00') || context.commitments.some(item => item.duration_minutes))) issues.push('The unstated fixed-visit duration was invented or the ticket was dropped')
  if (entry.name === 'infeasible' && context.commitments?.length) issues.push('A time window was invented as a fixed booking')
  if (entry.name === 'quiet-morning' && !JSON.stringify(context).includes('11')) issues.push('Requested start-after-11 constraint was lost from the brief')
  return issues
}

async function run() {
  if (!process.env.TM_SMOKE_EMAIL || !process.env.TM_SMOKE_PASSWORD) throw new Error('Set TM_SMOKE_EMAIL and TM_SMOKE_PASSWORD')
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const results = []
  try {
    await page.goto(base + '/login')
    await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
    await page.getByLabel('Password', { exact: true }).fill(process.env.TM_SMOKE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(base + '/')
    for (const [mode, name, turns] of cases.filter(item => !process.env.TM_CASES || process.env.TM_CASES.split(',').includes(item[1]))) {
      const entry = { mode, name, turns: [], failed: false }
      results.push(entry)
      try {
        await page.goto(base + '/ai-guide')
        await page.getByRole('button', { name: mode === 'plan' ? 'Plan for me' : 'Choose with me', exact: true }).click()
        for (const prompt of turns) {
          const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/ai/planning-context' && r.request().method() === 'POST', { timeout: 60000 })
          await page.getByRole('textbox', { name: 'Ask AI Guide' }).fill(prompt)
          await page.getByRole('button', { name: 'Send', exact: true }).click()
          const api = await response
          const body = await api.json().catch(() => null)
          await page.waitForTimeout(Number(process.env.TM_SETTLE_MS || 1600))
          const text = await page.locator('main').innerText()
          entry.turns.push({ apiStatus: api.status(), prompt, response: body, next: /Next: ([^\n]+)/.exec(text)?.[1], visibleText: text.slice(-1800), alerts: await page.getByRole('alert').allTextContents() })
        }
        entry.issues = reviewCase(entry)
        entry.failed = entry.issues.length > 0
        console.log(`${mode} ${name}: ${entry.issues.length ? 'FAIL ' + entry.issues.join('; ') : 'PASS'} / ${entry.turns.at(-1)?.next || 'unknown'}`)
      } catch (error) {
        entry.failed = true
        entry.error = error.message.slice(0, 500)
        console.log(`${mode} ${name}: FAIL ${entry.error.split('\n')[0]}`)
      }
      fs.writeFileSync(path.join(artifactDir, reportName), JSON.stringify(results, null, 2))
    }
    console.log(`Reviewed ${results.length} browser scenarios: ${results.filter(result => !result.failed).length} passed, ${results.filter(result => result.failed).length} failed. Report: ${path.join(artifactDir, reportName)}`)
  } finally { await browser.close() }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
