import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const url = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!url || !anonKey || !serviceKey || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url)) throw new Error('Journey adaptation tests require local Supabase only.')
const users: string[] = []

async function signup() {
  const response = await fetch(`${url}/auth/v1/signup`, { method: 'POST', headers: { apikey: anonKey!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `adapt-${randomUUID()}@example.test`, password: `Test-${randomUUID()}!` }) })
  const data = await response.json() as { user?: { id: string }; access_token?: string }
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local signup failed')
  users.push(data.user.id)
  return data.access_token
}

async function rpc(token: string, name: string, body: object) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: anonKey!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}

afterAll(async () => {
  for (const id of users) await fetch(`${url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: serviceKey!, Authorization: `Bearer ${serviceKey}` } })
})

it('protects completed stops and rejects a proposal after journey progress changes', async () => {
  process.env.SUPABASE_URL = url
  process.env.SUPABASE_PUBLISHABLE_KEY = anonKey
  const owner = await signup()
  const other = await signup()
  const auth = { Authorization: `Bearer ${owner}` }
  const trip = await request(app).post('/api/trips').set(auth).send({ title: 'Adaptation test', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10' })
  expect(trip.status).toBe(201)
  const tripId = trip.body.trip.id as string
  const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth).send({ date: '2030-05-10', expected_revision: 0 })
  expect(day.status).toBe(201)
  const dayId = day.body.day.id as string
  const ids: string[] = []
  for (const [index, title] of ['Duomo', 'Museum', 'Park'].entries()) {
    const item = await request(app).post(`/api/trip-days/${dayId}/items`).set(auth).send({ title, start_time: `${String(9 + index * 2).padStart(2, '0')}:00`, duration_minutes: 60, notes: null, expected_revision: index + 1 })
    expect(item.status).toBe(201)
    ids.push(item.body.item.id as string)
  }
  const base = `/api/trips/${tripId}/days/${dayId}/journey`
  const start = await request(app).post(base).set(auth).send({ action: 'start', item_id: ids[0], expected_revision: 0, expected_trip_revision: 4 })
  expect(start.status).toBe(200)
  const arrive = await request(app).post(base).set(auth).send({ action: 'arrive', item_id: ids[0], expected_revision: start.body.journey.revision, expected_trip_revision: 4 })
  expect(arrive.status).toBe(200)
  const visited = await request(app).post(base).set(auth).send({ action: 'visited', item_id: ids[0], expected_revision: arrive.body.journey.revision, expected_trip_revision: 4 })
  expect(visited.status).toBe(200)
  const revision = visited.body.journey.revision as number
  const operations = [{ itemId: ids[0], startTime: '09:00', durationMinutes: 60 }, { itemId: ids[1], startTime: '11:00', durationMinutes: 60 }, { itemId: ids[2], startTime: '13:00', durationMinutes: 60 }]
  const args = { p_trip_id: tripId, p_day_id: dayId, p_base_revision: 4, p_journey_revision: revision, p_operations: operations }
  const foreign = await rpc(other, 'create_journey_day_revision_proposal', args)
  expect(foreign.status).not.toBe(200)
  const removingVisited = await rpc(owner, 'create_journey_day_revision_proposal', { ...args, p_operations: operations.slice(1) })
  expect(removingVisited.body.message).toBe('JOURNEY_LOCKED_STOP')
  const proposal = await rpc(owner, 'create_journey_day_revision_proposal', args)
  expect(proposal).toEqual(expect.objectContaining({ status: 200 }))
  const next = await request(app).post(base).set(auth).send({ action: 'arrive', item_id: ids[1], expected_revision: revision, expected_trip_revision: 4 })
  expect(next.status).toBe(200)
  const stale = await rpc(owner, 'apply_ai_day_revision_proposal', { p_proposal_id: proposal.body.id })
  expect(stale.body.message).toBe('JOURNEY_CHANGED')
  const revised = await rpc(owner, 'create_journey_day_revision_proposal', { ...args, p_journey_revision: next.body.journey.revision, p_operations: operations.slice(0, 2) })
  expect(revised.status).toBe(200)
  const applied = await rpc(owner, 'apply_ai_day_revision_proposal', { p_proposal_id: revised.body.id })
  expect(applied.body).toMatchObject({ status: 'applied', applied_revision: 5 })
  const current = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
  expect(current.body.days[0].items.map((item: { id: string }) => item.id)).toEqual(ids.slice(0, 2))
  const fixed = await request(app).put(`/api/trip-items/${ids[1]}/fixed`).set(auth).send({ is_fixed: true, expected_revision: 5 })
  expect(fixed.status).toBe(200)
  const resumed = await request(app).post(base).set(auth).send({ action: 'resume', expected_revision: next.body.journey.revision, expected_trip_revision: 6 })
  expect(resumed.status).toBe(200)
  const changingFixed = await rpc(owner, 'create_journey_day_revision_proposal', { ...args, p_base_revision: 6, p_journey_revision: resumed.body.journey.revision, p_operations: [operations[0], { ...operations[1], startTime: '12:00' }] })
  expect(changingFixed.body.message).toBe('JOURNEY_LOCKED_STOP')
})

it('allows removal before a fixed booking without changing its time or completed progress', async () => {
  process.env.SUPABASE_URL = url
  process.env.SUPABASE_PUBLISHABLE_KEY = anonKey
  const token = await signup()
  const auth = { Authorization: `Bearer ${token}` }
  const created = await request(app).post('/api/trips').set(auth).send({ title: 'Fixed gap test', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10' })
  const trip = created.body.trip.id as string
  const addedDay = await request(app).post(`/api/trips/${trip}/days`).set(auth).send({ date: '2030-05-10', expected_revision: 0 })
  const day = addedDay.body.day.id as string
  const ids: string[] = []
  for (const [index, title] of ['Visited museum', 'Closed gallery', 'Fixed dinner'].entries()) {
    const item = await request(app).post(`/api/trip-days/${day}/items`).set(auth).send({ title, start_time: `${String(9 + index * 2).padStart(2, '0')}:00`, duration_minutes: 60, notes: null, expected_revision: index + 1 })
    expect(item.status).toBe(201)
    ids.push(item.body.item.id as string)
  }
  expect((await request(app).put(`/api/trip-items/${ids[2]}/fixed`).set(auth).send({ is_fixed: true, expected_revision: 4 })).status).toBe(200)
  const base = `/api/trips/${trip}/days/${day}/journey`
  let revision = 0
  for (const action of ['start', 'arrive', 'visited']) {
    const response = await request(app).post(base).set(auth).send({ action, item_id: ids[0], expected_revision: revision, expected_trip_revision: 5 })
    expect(response.status).toBe(200)
    revision = response.body.journey.revision as number
  }
  const operations = [{ itemId: ids[0], startTime: '09:00', durationMinutes: 60 }, { itemId: ids[2], startTime: '13:00', durationMinutes: 60 }]
  const proposal = await rpc(token, 'create_journey_day_revision_proposal', { p_trip_id: trip, p_day_id: day, p_base_revision: 5, p_journey_revision: revision, p_operations: operations })
  expect(proposal.status).toBe(200)
  expect((await rpc(token, 'apply_ai_day_revision_proposal', { p_proposal_id: proposal.body.id })).body.status).toBe('applied')
  expect((await rpc(token, 'apply_ai_day_revision_proposal', { p_proposal_id: proposal.body.id })).body.status).toBe('applied')
  const itinerary = await request(app).get(`/api/trips/${trip}/itinerary`).set(auth)
  expect(itinerary.body.days[0].items).toEqual([expect.objectContaining({ id: ids[0], position: 0, start_time: '09:00:00' }), expect.objectContaining({ id: ids[2], position: 1, start_time: '13:00:00', is_fixed: true })])
  const progress = await request(app).get(base).set(auth)
  expect(progress.body.journey.progress[ids[0]]).toBe('visited')
})
