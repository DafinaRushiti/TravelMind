import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const url = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!url || !anonKey || !serviceKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new Error('Local Supabase credentials required.')
const localUrl = url
const publicKey = anonKey
const adminKey = serviceKey
const tripFields = { title: 'Revision test', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-02' }

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, { method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `revision-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }) })
  const data = await response.json() as { access_token?: string; user?: { id: string } }
  if (!response.ok || !data.access_token || !data.user?.id) throw new Error('Local signup failed')
  return { token: data.access_token, id: data.user.id }
}
async function rpc(name: string, token: string, body: object) {
  const response = await fetch(`${localUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}

it('keeps saved-day revisions owned, atomic, repeat-safe, and stale-aware', async () => {
  process.env.SUPABASE_URL = localUrl
  process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
  const [alice, bob] = await Promise.all([signup(), signup()])
  const auth = { Authorization: `Bearer ${alice.token}` }
  const trip = await request(app).post('/api/trips').set(auth).send(tripFields)
  expect(trip.status).toBe(201)
  const tripId = trip.body.trip.id as string
  const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth).send({ date: '2026-10-01', expected_revision: 0 })
  expect(day.status).toBe(201)
  const dayId = day.body.day.id as string
  const first = await request(app).post(`/api/trip-days/${dayId}/items`).set(auth).send({ title: 'Museum', start_time: '09:00', duration_minutes: 60, notes: null, expected_revision: 1 })
  const second = await request(app).post(`/api/trip-days/${dayId}/items`).set(auth).send({ title: 'Park', start_time: '11:00', duration_minutes: 60, notes: null, expected_revision: 2 })
  expect(first.status).toBe(201)
  expect(second.status).toBe(201)
  const operations = [{ itemId: second.body.item.id as string, startTime: '09:00', durationMinutes: 90 }, { itemId: first.body.item.id as string, startTime: '12:00', durationMinutes: 60 }]
  const args = { p_trip_id: tripId, p_day_id: dayId, p_base_revision: 3, p_operations: operations }
  const foreign = await rpc('create_ai_day_revision_proposal', bob.token, args)
  expect(foreign.body.message).toBe('TRIP_NOT_FOUND')
  const invalid = await rpc('create_ai_day_revision_proposal', alice.token, { ...args, p_operations: [{ ...operations[0], itemId: randomUUID() }] })
  expect(invalid.body.message).toBe('AI_PROPOSAL_INVALID')
  const proposal = await rpc('create_ai_day_revision_proposal', alice.token, args)
  expect(proposal.status).toBe(200)
  const proposalId = proposal.body.id as string
  const bobRead = await fetch(`${localUrl}/rest/v1/ai_day_revision_proposals?select=*`, { headers: { apikey: publicKey, Authorization: `Bearer ${bob.token}` } })
  expect(await bobRead.json()).toEqual([])
  const directWrite = await fetch(`${localUrl}/rest/v1/ai_day_revision_proposals`, { method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: alice.id, trip_id: tripId, day_id: dayId, base_revision: 3, operations }) })
  expect(directWrite.status).toBe(403)
  expect((await rpc('apply_ai_day_revision_proposal', bob.token, { p_proposal_id: proposalId })).body.message).toBe('AI_PROPOSAL_NOT_FOUND')
  const before = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
  expect(before.body.days[0].items.map((item: { title: string }) => item.title)).toEqual(['Museum', 'Park'])
  const applied = await rpc('apply_ai_day_revision_proposal', alice.token, { p_proposal_id: proposalId })
  expect(applied.status).toBe(200)
  expect(applied.body).toMatchObject({ status: 'applied', applied_revision: 4 })
  const repeated = await rpc('apply_ai_day_revision_proposal', alice.token, { p_proposal_id: proposalId })
  expect(repeated.body).toEqual(applied.body)
  const after = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
  expect(after.body.trip.revision).toBe(4)
  expect(after.body.days[0].items.map((item: { title: string; start_time: string }) => [item.title, item.start_time])).toEqual([['Park', '09:00:00'], ['Museum', '12:00:00']])

  const stale = await rpc('create_ai_day_revision_proposal', alice.token, { ...args, p_base_revision: 4 })
  expect(stale.status).toBe(200)
  const change = await request(app).put(`/api/trip-items/${first.body.item.id}`).set(auth).send({ title: 'Museum', start_time: '13:00', duration_minutes: 60, notes: null, expected_revision: 4 })
  expect(change.status).toBe(200)
  expect((await rpc('apply_ai_day_revision_proposal', alice.token, { p_proposal_id: stale.body.id })).body.message).toBe('AI_PROPOSAL_STALE')
  const expiring = await rpc('create_ai_day_revision_proposal', alice.token, { ...args, p_base_revision: 5 })
  expect(expiring.status).toBe(200)
  const expired = await fetch(`${localUrl}/rest/v1/ai_day_revision_proposals?id=eq.${expiring.body.id}`, { method: 'PATCH', headers: { apikey: adminKey, Authorization: `Bearer ${adminKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expires_at: '2000-01-01T00:00:00Z' }) })
  expect(expired.status).toBe(204)
  expect((await rpc('apply_ai_day_revision_proposal', alice.token, { p_proposal_id: expiring.body.id })).body.message).toBe('AI_PROPOSAL_EXPIRED')
  const removal = await rpc('create_ai_day_revision_proposal', alice.token, { ...args, p_base_revision: 5, p_operations: [{ itemId: first.body.item.id as string, startTime: '13:00', durationMinutes: 60 }] })
  expect(removal.status).toBe(200)
  const removeApply = await rpc('apply_ai_day_revision_proposal', alice.token, { p_proposal_id: removal.body.id })
  expect(removeApply.body).toMatchObject({ status: 'applied', applied_revision: 6 })
  const remaining = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
  expect(remaining.body.days[0].items.map((item: { id: string }) => item.id)).toEqual([first.body.item.id])
})

it('accepts and applies an exact five-stop saved-day schedule', async () => {
  process.env.SUPABASE_URL = localUrl
  process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
  const owner = await signup()
  const auth = { Authorization: `Bearer ${owner.token}` }
  const trip = await request(app).post('/api/trips').set(auth).send(tripFields)
  expect(trip.status).toBe(201)
  const tripId = trip.body.trip.id as string
  const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth).send({ date: '2026-10-01', expected_revision: 0 })
  expect(day.status).toBe(201)
  const dayId = day.body.day.id as string
  const items: string[] = []
  for (let index = 0; index < 5; index += 1) {
    const result = await request(app).post(`/api/trip-days/${dayId}/items`).set(auth).send({ title: `Stop ${index + 1}`, start_time: null, duration_minutes: null, notes: null, expected_revision: index + 1 })
    expect(result.status).toBe(201)
    items.push(result.body.item.id as string)
  }
  const operations = items.map((itemId, index) => ({ itemId, startTime: `${String(8 + index * 2).padStart(2, '0')}:00`, durationMinutes: 60 }))
  const proposal = await rpc('create_ai_day_revision_proposal', owner.token, { p_trip_id: tripId, p_day_id: dayId, p_base_revision: 6, p_operations: operations })
  expect(proposal.status).toBe(200)
  const applied = await rpc('apply_ai_day_revision_proposal', owner.token, { p_proposal_id: proposal.body.id })
  expect(applied.body).toMatchObject({ status: 'applied', applied_revision: 7 })
  const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
  expect(itinerary.body.days[0].items.map((item: { start_time: string }) => item.start_time)).toEqual(['08:00:00', '10:00:00', '12:00:00', '14:00:00', '16:00:00'])
})
