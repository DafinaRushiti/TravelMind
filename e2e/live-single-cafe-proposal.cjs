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
const active = true
async function run() {
  const center = await destination.resolveDestinationCenter('Vlore', 'Albania')
  const existingCount = active ? 1 : 3
  const parks = (await places.searchPlaces(center.longitude, center.latitude, 'parks')).places.slice(0, existingCount)
  if (parks.length < existingCount) throw new Error('Not enough verified local park fixtures')
  const day = { id: 'day-2', date: '2026-09-29', items: parks.map((park, index) => ({ id: `existing-${index}`, external_place_id: park.id, title: park.name, place_address: park.address, place_latitude: park.latitude, place_longitude: park.longitude, place_category: park.category, start_time: active ? '07:00' : null, duration_minutes: active ? 30 : null, is_fixed: false })) }
  itinerary.getItinerary = async () => ({ trip: { revision: 5, destination_name: 'Vlore', destination_country: 'Albania' }, days: [day, { id: 'day-3', date: '2026-09-30', items: [] }] })
  origin.getTripOrigin = async () => null
  const snapshot = { revision: 3, current_item_id: day.items[0].id, progress: { [day.items[0].id]: 'visited' } }
  journeys.readJourney = async (_db, _user, _trip, dayId) => ({ journey: active && dayId === day.id ? snapshot : null })
  function authPlaceholder(){return {userId:'live-test',db:{}}}
  if(process.argv.includes('--clarification')){
    for(const wording of ['Can we add a stop to the second day?', 'Can we add a place to the second day?']){
      await assert.rejects(proposals.prepareSavedPlanProposal(authPlaceholder(), 'trip', [day.id], wording),e=>e.code==='CLARIFICATION' && Boolean(e.feedback))
    }
  }
  const request = 'hey i want for the second day to add a new caffe at 8 o clock'
  const auth = { userId: 'live-test', db: { rpc: async (_name, args) => ({ data: { id: '00000000-0000-4000-8000-000000000003', trip_id: '00000000-0000-4000-8000-000000000004', base_revision: 5, status: 'pending', expires_at: new Date(Date.now() + 600000).toISOString(), applied_revision: null, days: args.p_days }, error: null }) } }
  const result = await proposals.prepareSavedPlanProposal(auth, 'trip', [day.id], request)

  assert.equal(result.days.length,1)
  assert.equal(result.days[0].items.length,1)
  assert.equal(result.days[0].items[0].role,'coffee')
  assert.equal(result.days[0].items[0].start_time,'08:00')
  assert.match(result.days[0].items[0].category,/^catering.cafe/)
  assert.ok(result.days[0].full_schedule.some(item=>item.item_id===day.items[0].id))
  assert.deepEqual(result.days[0].journey,snapshot)
  fs.mkdirSync(path.join(__dirname,'.artifacts'),{recursive:true})
  fs.writeFileSync(path.join(__dirname,'.artifacts/live-single-cafe-report.json'),JSON.stringify({realAi:true,realProviders:true,persisted:false,passed:true,day:result.days[0]},null,2))
  console.log('Real Vlore single cafe at 08:00 with existing stop/progress retained: PASS')
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
