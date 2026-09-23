import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('Itinerary tests require local loopback Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `itinerary-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string }
  if (!response.ok || !data.access_token) throw new Error('Local itinerary signup failed.')
  return data.access_token
}

const fields = {
  title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain',
  destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04',
}
const item = { title: 'Sagrada Familia', start_time: '09:30', duration_minutes: 90, notes: 'Book tickets' }

describe('itinerary CRUD with real local Supabase', () => {
  it('checks ownership, dates, revisions, and day/item edits', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
    const created = await request(app).post('/api/trips').set(auth(alice)).send(fields)
    expect(created.status).toBe(201)
    const tripId = created.body.trip.id as string

    expect((await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(bob))).status).toBe(404)
    expect((await request(app).post(`/api/trips/${tripId}/days`).set(auth(bob)).send({ date: '2026-10-01', expected_revision: 0 })).status).toBe(404)
    expect((await request(app).post(`/api/trips/${tripId}/days`).set(auth(alice)).send({ date: '2026-10-08', expected_revision: 0 })).status).toBe(409)

    const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth(alice)).send({ date: '2026-10-01', expected_revision: 0 })
    expect(day.status).toBe(201)
    expect(day.body.day).toMatchObject({ date: '2026-10-01', day_number: 1 })
    const dayId = day.body.day.id as string
    expect((await request(app).post(`/api/trips/${tripId}/days`).set(auth(alice)).send({ date: '2026-10-02', expected_revision: 0 })).status).toBe(409)
    expect((await request(app).put(`/api/trip-days/${dayId}`).set(auth(bob)).send({ date: '2026-10-02', expected_revision: 1 })).status).toBe(404)
    expect((await request(app).post(`/api/trip-days/${dayId}/items`).set(auth(alice)).send({ ...item, duration_minutes: -5, expected_revision: 1 })).status).toBe(400)

    const added = await request(app).post(`/api/trip-days/${dayId}/items`).set(auth(alice)).send({ ...item, expected_revision: 1 })
    expect(added.status).toBe(201)
    expect(added.body.item).toMatchObject({ title: item.title, position: 0, duration_minutes: 90, notes: item.notes })
    const itemId = added.body.item.id as string
    expect((await request(app).put(`/api/trip-items/${itemId}`).set(auth(bob)).send({ ...item, expected_revision: 2 })).status).toBe(404)
    expect((await request(app).put(`/api/trip-items/${itemId}`).set(auth(alice)).send({ ...item, expected_revision: 1 })).status).toBe(409)

    const changed = await request(app).put(`/api/trip-items/${itemId}`).set(auth(alice)).send({ ...item, title: 'Basilica visit', expected_revision: 2 })
    expect(changed.status).toBe(200)
    expect(changed.body.item.title).toBe('Basilica visit')
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(alice))
    expect(itinerary.status).toBe(200)
    expect(itinerary.body.trip.revision).toBe(3)
    expect(itinerary.body.days[0].items[0].title).toBe('Basilica visit')

    expect((await request(app).delete(`/api/trip-items/${itemId}`).set(auth(alice)).send({ expected_revision: 3 })).status).toBe(204)
    const movedDate = await request(app).put(`/api/trip-days/${dayId}`).set(auth(alice)).send({ date: '2026-10-02', expected_revision: 4 })
    expect(movedDate.status).toBe(200)
    expect(movedDate.body.day).toMatchObject({ date: '2026-10-02', day_number: 2 })
    expect((await request(app).delete(`/api/trip-days/${dayId}`).set(auth(alice)).send({ expected_revision: 5 })).status).toBe(204)
    const empty = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(alice))
    expect(empty.body).toMatchObject({ trip: { revision: 6 }, days: [] })
  })

  it('moves and reorders items atomically, compacting both days and rolling back invalid moves', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
    const trip = await request(app).post('/api/trips').set(auth(alice)).send(fields)
    const tripId = trip.body.trip.id as string
    let revision = 0
    async function addDay(date: string) {
      const response = await request(app).post(`/api/trips/${tripId}/days`).set(auth(alice)).send({ date, expected_revision: revision++ })
      expect(response.status).toBe(201)
      return response.body.day.id as string
    }
    async function addItem(dayId: string, title: string) {
      const response = await request(app).post(`/api/trip-days/${dayId}/items`).set(auth(alice)).send({ ...item, title, expected_revision: revision++ })
      expect(response.status).toBe(201)
      return response.body.item.id as string
    }
    const [dayOne, dayTwo] = [await addDay('2026-10-01'), await addDay('2026-10-02')]
    const [first, second, third] = [await addItem(dayOne, 'A'), await addItem(dayOne, 'B'), await addItem(dayOne, 'C')]
    await addItem(dayTwo, 'D')

    const movePath = `/api/trip-items/${third}/move`
    expect((await request(app).post(movePath).set(auth(bob)).send({ target_day_id: dayOne, target_position: 0, expected_revision: revision })).status).toBe(404)
    expect((await request(app).post(movePath).set(auth(alice)).send({ target_day_id: dayOne, target_position: 99, expected_revision: revision })).status).toBe(409)
    expect((await request(app).post(movePath).set(auth(alice)).send({ target_day_id: dayOne, target_position: 0, expected_revision: revision })).status).toBe(200)
    revision += 1
    expect((await request(app).post(`/api/trip-items/${first}/move`).set(auth(alice)).send({ target_day_id: dayTwo, target_position: 1, expected_revision: revision })).status).toBe(200)
    revision += 1
    expect((await request(app).post(`/api/trip-items/${second}/move`).set(auth(alice)).send({ target_day_id: dayTwo, target_position: 0, expected_revision: revision - 1 })).status).toBe(409)

    const result = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(alice))
    expect(result.status).toBe(200)
    expect(result.body.trip.revision).toBe(revision)
    expect(result.body.days[0].items.map((value: { id: string; position: number }) => [value.id, value.position])).toEqual([[third, 0], [second, 1]])
    expect(result.body.days[1].items.map((value: { id: string; position: number }) => [value.id, value.position])).toEqual([[expect.any(String), 0], [first, 1]])
  })
})
