const assert = require('node:assert/strict')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const { searchDestinations } = require('../server/dist/services/destination-service')
const { selectAutomaticTripPlaces } = require('../server/dist/services/automatic-trip-planning-service')
async function run() {
  const destinations = await searchDestinations('Spille, Albania')
  const destination = destinations.destinations[0]
  assert(destination, 'Spille must resolve')
  const result = await selectAutomaticTripPlaces({ userId: 'synthetic-sparse-test', db: {} }, {
    destination_id: destination.id, destination_name: destination.name, destination_country: destination.country,
    start_date: '2026-10-01', end_date: '2026-10-03', interests: ['surprise me'], pace: 'balanced', max_walking_km: 4,
  })
  const ids = result.days.flatMap(day => day.place_ids)
  assert.equal(new Set(ids).size, ids.length)
  assert(ids.every(id => result.places.some(place => place.id === id)))
  assert(result.places.length || result.availability_notice)
  const { generateNewTripDay, recoverDefaultNewTripDay, NewTripDayError } = require('../server/dist/services/new-trip-day-service')
  const constraints = { pace: 'balanced', startTime: '08:00', endTime: '20:00', maxWalkingKm: 4, maxLegMeters: null, foodStop: false }
  for (const day of result.days) {
    const places = day.place_ids.map(id => result.places.find(place => place.id === id))
    let schedule
    try { schedule = await generateNewTripDay(day.date, destination.name, 'surprise me', places, undefined, constraints) }
    catch (error) { if (!(error instanceof NewTripDayError) || error.code !== 'INVALID_OUTPUT') throw error; schedule = recoverDefaultNewTripDay(places, constraints) }
    assert(schedule.length > 0)
    assert(schedule.every(item => day.place_ids.includes(item.placeId)))
  }
  console.log(JSON.stringify({ destination: destination.name, days: result.days.length, verifiedPlaces: result.places.length, notice: result.availability_notice }))
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
