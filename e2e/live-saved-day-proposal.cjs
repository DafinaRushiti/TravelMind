const fs = require('node:fs')
const assert = require('node:assert/strict')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const itinerary = require('../server/dist/services/itinerary-service')
const origin = require('../server/dist/services/trip-origin-service')
const proposals = require('../server/dist/services/saved-plan-proposal-service')
const destination = require('../server/dist/services/destination-service')
const places = require('../server/dist/services/place-service')
const journeys = require('../server/dist/services/journey-service')
const active = process.argv.includes('--active-journey')
async function run() {
  const center = await destination.resolveDestinationCenter('Pristina', 'Kosovo')
  const existingCount = active ? 1 : 3
  const parks = (await places.searchPlaces(center.longitude, center.latitude, 'parks')).places.slice(0, existingCount)
  if (parks.length < existingCount) throw new Error('Not enough verified local park fixtures')
  const day = { id: 'day-2', date: '2026-09-29', items: parks.map((park, index) => ({ id: `existing-${index}`, external_place_id: park.id, title: park.name, place_address: park.address, place_latitude: park.latitude, place_longitude: park.longitude, place_category: park.category, start_time: active ? '07:00' : null, duration_minutes: active ? 30 : null, is_fixed: false })) }
  itinerary.getItinerary = async () => ({ trip: { revision: 5, destination_name: 'Pristina', destination_country: 'Kosovo' }, days: [day, { id: 'day-3', date: '2026-09-30', items: [] }] })
  origin.getTripOrigin = async () => null
  const snapshot = { revision: 3, current_item_id: day.items[0].id, progress: { [day.items[0].id]: 'visited' } }
  journeys.readJourney = async (_db, _user, _trip, dayId) => ({ journey: active && dayId === day.id ? snapshot : null })
  const request = 'Can you add more places on day 2 and day 3? Pick the best: 2 food places, 1 coffe and 2 sights on each day.'
  const auth = { userId: 'live-test', db: { rpc: async (_name, args) => ({ data: { id: '00000000-0000-4000-8000-000000000003', trip_id: '00000000-0000-4000-8000-000000000004', base_revision: 5, status: 'pending', expires_at: new Date(Date.now() + 600000).toISOString(), applied_revision: null, days: args.p_days }, error: null }) } }
  const result = await proposals.prepareSavedPlanProposal(auth, 'trip', [day.id, 'day-3'], request)
  const summary = { days: result.days.map(day => ({ date: day.day_date, additions: day.items.map(item => ({ role: item.role, start_time: item.start_time, category: item.category })), existingCount: day.full_schedule.filter(item => item.item_id).length, walkingMeters: day.route?.distanceMeters ?? null, scheduleStatus: day.schedule_review.status })) }
  fs.mkdirSync(path.join(__dirname, '.artifacts'), { recursive: true })
  if (active) {
    assert.deepEqual(result.days[0].journey, snapshot)
    assert.equal(result.days[0].full_schedule[0].item_id, day.items[0].id)
    assert.equal(result.days[0].full_schedule[0].start_time, '07:00')
    assert.equal(result.days[0].full_schedule[0].duration_minutes, 30)
  }
  fs.writeFileSync(path.join(__dirname, `.artifacts/live-saved-day-${active ? 'active-' : ''}proposal.json`), JSON.stringify({ realAi: true, realPlaces: true, realRouting: true, mockedItineraryAndStorage: true, ...summary }, null, 2))
  console.log(JSON.stringify(summary))
  if (summary.days.length !== 2 || summary.days.some(day => day.additions.length !== 5 || day.scheduleStatus === 'conflict') || summary.days[0].existingCount !== existingCount || summary.days[1].existingCount !== 0 || new Set(result.days.flatMap(day => day.items.map(item => item.place_id))).size !== 10) process.exitCode = 1
}
run().catch(error => { console.error(error.code || error.message); process.exitCode = 1 })
