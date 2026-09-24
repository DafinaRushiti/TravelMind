import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('Trip CRUD tests require local loopback Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `crud-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string; user?: { id: string } }
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local trip CRUD signup failed.')
  return { id: data.user.id, token: data.access_token }
}

const fields = {
  title: 'Barcelona visit', destination_name: 'Barcelona', destination_country: 'Spain',
  destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04',
}

describe('authenticated trip CRUD (local Supabase)', () => {
  it('creates a trip and every inclusive day atomically through the owner-scoped RPC', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const rpc = async (token: string, payload: Record<string, unknown>) => fetch(`${localUrl}/rest/v1/rpc/create_trip_with_days`, {
      method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })
    const payload = {
      p_title: 'Leap-day break', p_destination_name: 'Barcelona', p_destination_country: 'Spain',
      p_destination_timezone: 'Europe/Madrid', p_start_date: '2028-02-28', p_end_date: '2028-03-01',
    }
    const failed = await rpc(alice.token, { ...payload, p_destination_timezone: 'Invalid/Timezone' })
    expect(failed.ok).toBe(false)
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${alice.token}`)).body.trips).toEqual([])

    const created = await rpc(alice.token, payload)
    expect(created.status).toBe(200)
    const trip = await created.json() as { id: string; user_id: string; revision: number }
    expect(trip).toMatchObject({ user_id: alice.id, revision: 0 })
    const ownerItinerary = await request(app).get(`/api/trips/${trip.id}/itinerary`).set('Authorization', `Bearer ${alice.token}`)
    expect(ownerItinerary.body.days.map((day: { date: string; day_number: number }) => ({ date: day.date, day_number: day.day_number }))).toEqual([
      { date: '2028-02-28', day_number: 1 }, { date: '2028-02-29', day_number: 2 }, { date: '2028-03-01', day_number: 3 },
    ])
    expect((await request(app).get(`/api/trips/${trip.id}/itinerary`).set('Authorization', `Bearer ${bob.token}`)).status).toBe(404)
  })

  it('creates, lists, edits, and deletes only the caller’s trip with revision protection', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    expect((await request(app).post('/api/trips').send(fields)).status).toBe(401)
    const created = await request(app).post('/api/trips').set('Authorization', `Bearer ${alice.token}`).send(fields)
    expect(created.status).toBe(201)
    expect(created.body.trip).toMatchObject({ user_id: alice.id, revision: 0, ...fields })
    const tripId = created.body.trip.id as string
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${alice.token}`)).body.trips).toEqual([expect.objectContaining({ id: tripId })])
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${bob.token}`)).body.trips).toEqual([])
    expect((await request(app).get(`/api/trips/${tripId}`).set('Authorization', `Bearer ${bob.token}`)).status).toBe(404)
    expect((await request(app).put(`/api/trips/${tripId}`).set('Authorization', `Bearer ${bob.token}`).send({ ...fields, status: 'upcoming', expected_revision: 0 })).status).toBe(404)

    const edited = await request(app).put(`/api/trips/${tripId}`).set('Authorization', `Bearer ${alice.token}`).send({ ...fields, title: 'Updated trip', status: 'upcoming', expected_revision: 0 })
    expect(edited.status).toBe(200)
    expect(edited.body.trip).toMatchObject({ title: 'Updated trip', revision: 1 })
    expect((await request(app).put(`/api/trips/${tripId}`).set('Authorization', `Bearer ${alice.token}`).send({ ...fields, status: 'draft', expected_revision: 0 })).status).toBe(409)
    expect((await request(app).delete(`/api/trips/${tripId}`).set('Authorization', `Bearer ${alice.token}`).send({ expected_revision: 0 })).status).toBe(409)
    expect((await request(app).delete(`/api/trips/${tripId}`).set('Authorization', `Bearer ${bob.token}`).send({ expected_revision: 1 })).status).toBe(404)
    expect((await request(app).delete(`/api/trips/${tripId}`).set('Authorization', `Bearer ${alice.token}`).send({ expected_revision: 1 })).status).toBe(204)
    expect((await request(app).get(`/api/trips/${tripId}`).set('Authorization', `Bearer ${alice.token}`)).status).toBe(404)
  })

  it('rejects invalid input and direct Data API mutation', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    expect((await request(app).post('/api/trips').set('Authorization', `Bearer ${alice.token}`).send({ ...fields, end_date: '2026-09-01' })).status).toBe(400)
    expect((await request(app).post('/api/trips').set('Authorization', `Bearer ${alice.token}`).send({ ...fields, user_id: randomUUID() })).status).toBe(400)
    const direct = await fetch(`${localUrl}/rest/v1/trips`, {
      method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...fields, user_id: alice.id }),
    })
    expect(direct.status).toBe(403)
  })

  it('recomputes existing day numbers when the trip start date changes', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const auth = { Authorization: `Bearer ${alice.token}` }
    const created = await request(app).post('/api/trips').set(auth).send(fields)
    const tripId = created.body.trip.id as string
    expect((await request(app).post(`/api/trips/${tripId}/days`).set(auth).send({ date: '2026-10-02', expected_revision: 0 })).status).toBe(201)
    expect((await request(app).post(`/api/trips/${tripId}/days`).set(auth).send({ date: '2026-10-03', expected_revision: 1 })).status).toBe(201)

    const changed = await request(app).put(`/api/trips/${tripId}`).set(auth).send({ ...fields, start_date: '2026-09-30', status: 'draft', expected_revision: 2 })
    expect(changed.status).toBe(200)
    expect(changed.body.trip.revision).toBe(3)
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
    expect(itinerary.body.days.map((day: { day_number: number }) => day.day_number)).toEqual([3, 4])

    expect((await request(app).put(`/api/trips/${tripId}`).set(auth).send({ ...fields, start_date: '2026-10-03', status: 'draft', expected_revision: 3 })).status).toBe(409)
    const unchanged = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
    expect(unchanged.body.trip.revision).toBe(3)
    expect(unchanged.body.days.map((day: { day_number: number }) => day.day_number)).toEqual([3, 4])
  })
})
