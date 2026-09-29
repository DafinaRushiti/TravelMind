const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })

const aiProvider = require('../server/dist/services/ai-provider-request')
const originalFetch = aiProvider.fetchAiProvider
let aiCalls = 0
aiProvider.fetchAiProvider = async options => { aiCalls += 1; return originalFetch(options) }

const { resolveDestinationCenter } = require('../server/dist/services/destination-service')
const { searchPlaces, getPlaceDetails } = require('../server/dist/services/place-service')
const { generateNewTripDay, NewTripDayError } = require('../server/dist/services/new-trip-day-service')
const { walkingRoute } = require('../server/dist/services/routing-service')
const { fitWalkingBetweenVisits, reviewWalkingSchedule } = require('../server/dist/services/schedule-feasibility-service')

const cases = [
  { city: 'Paris', country: 'France', category: 'sights', pace: 'balanced', preferences: 'Three central sights with time to look around.' },
  { city: 'Pristina', country: 'Kosovo', category: 'cafes', pace: 'relaxed', preferences: 'Three verified cafes with an unhurried afternoon.' },
  { city: 'Berlin', country: 'Germany', location: { longitude: 13.395131, latitude: 52.517389 }, category: 'parks', pace: 'active', preferences: 'Three parks for an active walking day.' },
]

async function runCase(scenario) {
  // Berlin has two exact-name provider results; use the explicitly selected city coordinates.
  const center = await resolveDestinationCenter(scenario.city, scenario.country, scenario.location)
  const choices = (await searchPlaces(center.longitude, center.latitude, scenario.category)).places.slice(0, 3)
  assert.equal(choices.length, 3, `${scenario.city}: expected three real ${scenario.category}`)
  const places = await Promise.all(choices.map(place => getPlaceDetails(place.id)))
  const candidates = places.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, category: place.category }))
  const constraints = { pace: scenario.pace, maxWalkingKm: null, maxLegMeters: null, foodStop: false, startTime: '08:00', endTime: '20:00' }
  const beforeCalls = aiCalls
  try {
    let items = await generateNewTripDay('2026-10-03', scenario.city, scenario.preferences, candidates, undefined, constraints)
    const route = await walkingRoute(items.map(item => [item.place.longitude, item.place.latitude]))
    items = fitWalkingBetweenVisits(items, route, constraints.endTime, new Set(), false, false) ?? items
    const review = reviewWalkingSchedule(items.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), route)
    assert.notEqual(review.status, 'conflict', `${scenario.city}: real Mapbox route conflicts with AI schedule`)
    return { city: scenario.city, category: scenario.category, pace: scenario.pace, result: 'valid_ai_schedule', aiCalls: aiCalls - beforeCalls, placeCount: items.length, routeMeters: Math.round(route.distanceMeters), times: items.map(item => item.startTime) }
  } catch (error) {
    return { city: scenario.city, category: scenario.category, pace: scenario.pace, result: error instanceof NewTripDayError ? error.code : 'route_or_provider_error', aiCalls: aiCalls - beforeCalls, detail: error instanceof Error ? error.message : String(error) }
  }
}

async function run() {
  for (const name of ['OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'GEOAPIFY_API_KEY', 'MAPBOX_ACCESS_TOKEN']) assert.ok(process.env[name], `Configure ${name} for live evaluation.`)
  const results = []
  for (const scenario of cases) results.push(await runCase(scenario))
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-guided-day-matrix-report.json'), JSON.stringify({ realAi: true, realPlaces: true, realRoutes: true, results }, null, 2))
  console.log(JSON.stringify(results))
  if (results.some(result => result.result !== 'valid_ai_schedule')) process.exitCode = 1
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
