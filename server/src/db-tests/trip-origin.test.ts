import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const url = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!url || !anonKey || !serviceKey || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url)) throw new Error('Trip origin tests require local Supabase only.')
const users: string[] = []
async function signup() {
  const response = await fetch(`${url}/auth/v1/signup`, { method: 'POST', headers: { apikey: anonKey!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `origin-${randomUUID()}@example.test`, password: `Test-${randomUUID()}!` }) })
  const data = await response.json() as { user?: { id: string }; access_token?: string }
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local signup failed')
  users.push(data.user.id)
  return data.access_token
}
async function rpc(token: string, name: string, body: object) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: anonKey!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}
afterAll(async () => { for (const id of users) await fetch(`${url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: serviceKey!, Authorization: `Bearer ${serviceKey}` } }) })

it('atomically confirms a reviewed origin with new-trip stops, protects ownership and preserves retry state', async () => {
  const owner = await signup(); const other = await signup()
  const origin = { query: 'Test Hotel', name: 'Test Hotel', address: 'Test Street, Milan', external_place_id: 'hotel-test', latitude: 45.4642, longitude: 9.19, kind: 'stay', provider: 'geoapify', return_to_origin: true }
  const args = { p_title: 'Origin proposal', p_destination_name: 'Milan', p_destination_country: 'Italy', p_destination_timezone: 'Europe/Rome', p_start_date: '2030-05-10', p_end_date: '2030-05-11', p_operations: [{ dayDate: '2030-05-10', placeId: 'museum-test', name: 'Museum', latitude: 45.46, longitude: 9.19, category: 'tourism.sights', address: 'Milan', startTime: '10:00', durationMinutes: 60 }], p_fixed_commitments: [], p_origin: origin }
  const created = await rpc(owner, 'create_ai_multi_day_trip_proposal_with_origin', args)
  expect(created).toMatchObject({ status: 200 }); expect(created.body.origin).toEqual(origin)
  expect(created.body.trip_id).toBeNull()
  expect((await rpc(other, 'apply_ai_new_trip_proposal', { p_proposal_id: created.body.id })).body.message).toBe('AI_NEW_TRIP_NOT_FOUND')
  const applied = await rpc(owner, 'apply_ai_new_trip_proposal', { p_proposal_id: created.body.id })
  expect(applied.status).toBe(200)
  const tripId = applied.body.trip_id as string
  const read = async (token: string) => (await fetch(`${url}/rest/v1/trip_origins?trip_id=eq.${tripId}`, { headers: { apikey: anonKey!, Authorization: `Bearer ${token}` } })).json() as Promise<Record<string, unknown>[]>
  expect(await read(owner)).toEqual([expect.objectContaining({ name: 'Test Hotel', return_to_origin: true })])
  expect(await read(other)).toEqual([])
  expect((await rpc(owner, 'clear_trip_origin', { p_trip_id: tripId, p_expected_revision: 1 })).status).toBe(200)
  expect((await rpc(owner, 'apply_ai_new_trip_proposal', { p_proposal_id: created.body.id })).body.trip_id).toBe(tripId)
  expect(await read(owner)).toEqual([])
  expect((await rpc(owner, 'create_ai_multi_day_trip_proposal_with_origin', { ...args, p_origin: { ...origin, latitude: null } })).body.message).toBe('AI_NEW_TRIP_INVALID')
  expect((await rpc(owner, 'create_ai_multi_day_trip_proposal_with_origin', { ...args, p_origin: { ...origin, name: 42 } })).body.message).toBe('AI_NEW_TRIP_INVALID')
})

it('stores an optional owned origin with revision checks and no direct client writes', async () => {
  process.env.SUPABASE_URL = url
  process.env.SUPABASE_PUBLISHABLE_KEY = anonKey
  const owner = await signup()
  const other = await signup()
  const trip = await request(app).post('/api/trips').set('Authorization', `Bearer ${owner}`).send({ title: 'Origin test', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10' })
  expect(trip.status).toBe(201)
  const tripId = trip.body.trip.id as string
  const args = { p_trip_id: tripId, p_expected_revision: 0, p_name: 'Test Hotel', p_address: 'Test Street, Milan', p_external_place_id: 'geo-test', p_latitude: 45.4642, p_longitude: 9.19, p_kind: 'stay' }
  expect((await rpc(other, 'set_trip_origin', args)).body.message).toBe('TRIP_NOT_FOUND')
  const saved = await rpc(owner, 'set_trip_origin', args)
  expect(saved.status).toBe(200)
  expect(saved.body).toMatchObject({ name: 'Test Hotel', trip_id: tripId, kind: 'stay' })
  expect((await rpc(owner, 'set_trip_origin', args)).body.message).toBe('TRIP_CONFLICT')
  const otherRead = await fetch(`${url}/rest/v1/trip_origins?trip_id=eq.${tripId}`, { headers: { apikey: anonKey!, Authorization: `Bearer ${other}` } })
  expect(await otherRead.json()).toEqual([])
  const directWrite = await fetch(`${url}/rest/v1/trip_origins`, { method: 'POST', headers: { apikey: anonKey!, Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ trip_id: tripId, ...args }) })
  expect(directWrite.ok).toBe(false)
  expect((await rpc(other, 'clear_trip_origin', { p_trip_id: tripId, p_expected_revision: 1 })).body.message).toBe('TRIP_NOT_FOUND')
  const cleared = await rpc(owner, 'clear_trip_origin', { p_trip_id: tripId, p_expected_revision: 1 })
  expect(cleared.body).toBe(true)
  const ownRead = await fetch(`${url}/rest/v1/trip_origins?trip_id=eq.${tripId}`, { headers: { apikey: anonKey!, Authorization: `Bearer ${owner}` } })
  expect(await ownRead.json()).toEqual([])
})
