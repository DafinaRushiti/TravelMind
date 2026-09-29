const assert = require('node:assert/strict')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const { createClient } = require('@supabase/supabase-js')
const tripService = require('../server/dist/services/trip-service')
const items = require('../server/dist/services/itinerary-service')
const { previewItemSchedule, saveItemSchedule } = require('../server/dist/services/item-edit-schedule-service')
const { resolveDestinationCenter } = require('../server/dist/services/destination-service')
const { searchPlaces } = require('../server/dist/services/place-service')
async function run() {
  assert(process.env.TM_SMOKE_EMAIL && process.env.TM_SMOKE_PASSWORD, 'Supply smoke credentials through environment variables')
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const login = await db.auth.signInWithPassword({ email: process.env.TM_SMOKE_EMAIL, password: process.env.TM_SMOKE_PASSWORD })
  if (login.error) throw new Error('Smoke account sign-in failed')
  const userId = login.data.user.id
  let trip
  try {
    trip = await tripService.createTripWithDays(db, { title: 'QA temporary schedule cascade', destination_name: 'Vlore', destination_country: 'Albania', destination_timezone: 'Europe/Tirane', start_date: '2026-11-01', end_date: '2026-11-01' })
    const read = () => items.getItinerary(db, userId, trip.id)
    let current = await read()
    const dayId = current.days[0].id
    const center = await resolveDestinationCenter('Vlore', 'Albania')
    const pool = [...(await searchPlaces(center.longitude, center.latitude, 'parks')).places, ...(await searchPlaces(center.longitude, center.latitude, 'cafes')).places]
    const parks = [...new Map(pool.map(place => [place.id, place])).values()].slice(0, 2)
    assert.equal(parks.length, 2)
    for (const park of parks) {
      current = await read()
      await items.addPlaceToDay(db, userId, dayId, current.trip.revision, park.id)
    }
    current = await read()
    const [first, second] = current.days[0].items
    const fields = { title: first.title, start_time: '08:00', duration_minutes: 60, notes: null }
    await items.updateItem(db, first.id, current.trip.revision, fields)
    current = await read()
    await items.updateItem(db, second.id, current.trip.revision, { title: second.title, start_time: '09:00', duration_minutes: 30, notes: null })
    current = await read()
    const edit = { ...fields, start_time: '09:00', duration_minutes: 70 }
    const preview = await previewItemSchedule(db, userId, first.id, current.trip.revision, edit)
    assert(preview.schedule[1].start_time >= '10:10', 'Walking must follow the 70-minute visit')
    const baseRevision = current.trip.revision
    await saveItemSchedule(db, userId, first.id, baseRevision, edit)
    current = await read()
    assert.equal(current.trip.revision, baseRevision + 1, 'One atomic mutation advances exactly one revision')
    assert.equal(current.days[0].items[0].start_time.slice(0, 5), '09:00')
    assert.equal(current.days[0].items[0].duration_minutes, 70)
    assert(current.days[0].items[1].start_time.slice(0, 5) >= '10:10')
    assert.deepEqual(current.days[0].items.map(item => item.id), [first.id, second.id])
    await assert.rejects(saveItemSchedule(db, userId, first.id, baseRevision, edit), error => error.code === 'CONFLICT')
    await items.setItemFixed(db, second.id, current.trip.revision, true)
    current = await read()
    const snapshot = JSON.stringify(current)
    await assert.rejects(saveItemSchedule(db, userId, first.id, current.trip.revision, { ...edit, start_time: '12:00' }), /fixed/)
    assert.equal(JSON.stringify(await read()), snapshot, 'A fixed conflict leaves the complete itinerary unchanged')
    console.log('PASS: real Supabase atomic save, real Mapbox walking, stop order, stale revision and fixed-conflict rollback')
  } finally {
    if (trip) { const current = await items.getItinerary(db, userId, trip.id); await tripService.deleteTrip(db, trip.id, current.trip.revision); console.log('Temporary QA trip removed') }
    await db.auth.signOut()
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
