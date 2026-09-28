const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })

const aiProvider = require('../server/dist/services/ai-provider-request')
const actualFetchAiProvider = aiProvider.fetchAiProvider
const modelAttempts = []
aiProvider.fetchAiProvider = async options => {
  const response = await actualFetchAiProvider(options)
  try {
    const body = await response.clone().json()
    const content = body.choices?.[0]?.message?.content
    const parsed = JSON.parse(typeof content === 'string' ? content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '') : '')
    modelAttempts.push({ items: Array.isArray(parsed.items) ? parsed.items.map(item => ({ placeId: item.placeId, startTime: item.startTime, durationMinutes: item.durationMinutes })) : null })
  } catch { modelAttempts.push({ parseError: true }) }
  return response
}

const { resolveDestinationCenter } = require('../server/dist/services/destination-service')
const { searchPlaces, getPlaceDetails } = require('../server/dist/services/place-service')
const { generateNewTripDay, fallbackNewTripDay, NewTripDayError } = require('../server/dist/services/new-trip-day-service')
const { walkingRoute } = require('../server/dist/services/routing-service')
const { fitWalkingBetweenVisits, reviewWalkingSchedule } = require('../server/dist/services/schedule-feasibility-service')

async function run() {
  for (const name of ['OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'GEOAPIFY_API_KEY', 'MAPBOX_ACCESS_TOKEN']) {
    assert.ok(process.env[name], `Configure backend ${name} before this live check.`)
  }
  const center = await resolveDestinationCenter('Tokyo', 'Japan')
  const discovered = []
  for (const [longitude, latitude] of [[center.longitude, center.latitude], [139.702, 35.693], [139.701, 35.659]]) {
    for (const place of (await searchPlaces(longitude, latitude, 'shopping')).places) {
      if (!discovered.some(existing => existing.id === place.id)) discovered.push(place)
    }
    if (discovered.length >= 14) break
  }
  assert.ok(discovered.length >= 14, `Expected 14 real Tokyo shopping places; found ${discovered.length}.`)
  const selected = discovered.slice(0, 14)
  const dayPlaces = await Promise.all(selected.slice(0, Math.ceil(selected.length / 5)).map(place => getPlaceDetails(place.id)))
  assert.equal(dayPlaces.length, 3)
  assert.equal(new Set(dayPlaces.map(place => place.external_place_id)).size, 3)
  const candidates = dayPlaces.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, category: place.category }))
  const constraints = { pace: 'relaxed', maxWalkingKm: null, maxLegMeters: null, foodStop: false, startTime: '08:00', endTime: '20:00' }
  let items
  let scheduleSource = 'openrouter'
  try {
    items = await generateNewTripDay('2026-10-03', 'Tokyo', 'A relaxed day of shopping', candidates, undefined, constraints)
  } catch (error) {
    if (!(error instanceof NewTripDayError) || error.code !== 'INVALID_OUTPUT') throw error
    items = fallbackNewTripDay(candidates, constraints)
    scheduleSource = 'provisional_recovery_after_invalid_ai'
  }
  assert.equal(items.length, 3)
  const route = await walkingRoute(items.map(item => [item.place.longitude, item.place.latitude]))
  const fitted = fitWalkingBetweenVisits(items, route, constraints.endTime, new Set(), false, false)
  if (fitted) items = fitted
  const review = reviewWalkingSchedule(items.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), route)
  assert.notEqual(review.status, 'conflict', `Live day schedule conflicts with the Mapbox route: ${review.conflicts?.join('; ')}`)
  const summary = { realAi: true, realPlaces: true, realRoute: true, selectedAcrossFiveDays: selected.length, selectedForDayThree: items.length, scheduleSource, routeMeters: Math.round(route.distanceMeters), times: items.map(item => item.startTime), scheduleStatus: review.status, modelAttempts }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-guided-day-report.json'), JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary))
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
