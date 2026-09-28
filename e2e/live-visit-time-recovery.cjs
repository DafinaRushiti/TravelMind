const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const { resolveDestinationCenter } = require('../server/dist/services/destination-service')
const { searchPlaces, getPlaceDetails } = require('../server/dist/services/place-service')
const { resolveRequestedVisitTimes, fallbackNewTripDay } = require('../server/dist/services/new-trip-day-service')
const { walkingRoute } = require('../server/dist/services/routing-service')
const { fitWalkingBetweenVisits, reviewWalkingSchedule } = require('../server/dist/services/schedule-feasibility-service')
const cases = [
  { city: 'Pristina', country: 'Kosovo', preferences: 'Breakfast at 08:30, one sight, dinner at 18:00', times: ['08:30', '18:00'], coffee: false },
  { city: 'Paris', country: 'France', preferences: 'Breakfast at 09:00, one sight, coffee at 3 pm and dinner at 19:00', times: ['09:00', '15:00', '19:00'], coffee: true },
  { city: 'Tokyo', country: 'Japan', preferences: 'One sight, coffee at 15:30, breakfast at 08:15 and dinner at 18:45', times: ['08:15', '15:30', '18:45'], coffee: true },
]
async function run() {
  const results = []
  for (const scenario of cases) {
    try {
      const center = await resolveDestinationCenter(scenario.city, scenario.country)
      const restaurants = (await searchPlaces(center.longitude, center.latitude, 'restaurants')).places.slice(0, 2)
      const sights = (await searchPlaces(center.longitude, center.latitude, 'sights')).places.slice(0, 1)
      const cafes = scenario.coffee ? (await searchPlaces(center.longitude, center.latitude, 'cafes')).places.filter(place => ![...restaurants, ...sights].some(existing => existing.id === place.id)).slice(0, 1) : []
      const details = await Promise.all([...restaurants, ...sights, ...cafes].map(place => getPlaceDetails(place.id)))
      const places = details.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, category: place.category, latitude: place.latitude, longitude: place.longitude }))
      const pins = await resolveRequestedVisitTimes(scenario.preferences, places)
      assert.deepEqual(pins.map(pin => pin.startTime).sort(), [...scenario.times].sort(), 'Real AI must extract all requested times')
      const constraints = { pace: 'balanced', startTime: '08:00', endTime: '21:00', maxWalkingKm: null, maxLegMeters: null, foodStop: false }
      // Deliberately invoke production recovery to prove the invalid-schedule path.
      const recovery = fallbackNewTripDay(places, constraints, pins)
      const route = await walkingRoute(recovery.map(stop => [stop.place.longitude, stop.place.latitude]))
      const fitted = fitWalkingBetweenVisits(recovery, route, constraints.endTime, new Set(pins.map(pin => pin.placeId)))
      assert(fitted, 'Real walking must fit the recovered schedule')
      for (const pin of pins) assert.equal(fitted.find(stop => stop.placeId === pin.placeId)?.startTime, pin.startTime)
      assert.notEqual(reviewWalkingSchedule(fitted.map(stop => ({ name: stop.place.name, startTime: stop.startTime, durationMinutes: stop.durationMinutes })), route).status, 'conflict')
      results.push({ city: scenario.city, passed: true, times: pins.map(pin => pin.startTime), walkingMeters: Math.round(route.distanceMeters) })
    } catch (error) { results.push({ city: scenario.city, passed: false, error: error.message }) }
    console.log(`${scenario.city}: ${results.at(-1).passed ? 'PASS' : 'FAIL'}`)
  }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '.artifacts/live-visit-time-recovery-report.json'), JSON.stringify({ realAi: true, realPlaces: true, realRouting: true, forcedRecovery: true, results }, null, 2))
  if (results.some(result => !result.passed)) process.exitCode = 1
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
