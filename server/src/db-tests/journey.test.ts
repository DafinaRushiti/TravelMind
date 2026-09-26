import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const url = process.env.LOCAL_SUPABASE_URL
const key = process.env.LOCAL_SUPABASE_ANON_KEY
const admin = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!url || !key || !admin || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error('Journey tests require local Supabase only.')
const users: string[] = []
async function signup() {
  const response = await fetch(`${url}/auth/v1/signup`, { method: 'POST', headers: { apikey: key!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `journey-${randomUUID()}@example.test`, password: `Test-${randomUUID()}!` }) })
  const data = await response.json() as { user: { id: string }; access_token: string }
  if (!response.ok || !data.access_token) throw new Error('Signup failed')
  users.push(data.user.id); return data.access_token
}
afterAll(async () => { for (const id of users) await fetch(`${url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: admin!, Authorization: `Bearer ${admin}` } }) })

it('persists owner-only journey progress, rejects stale actions, and reconciles itinerary edits', async () => {
  process.env.SUPABASE_URL = url; process.env.SUPABASE_PUBLISHABLE_KEY = key
  const owner = await signup(); const other = await signup()
  const created = await request(app).post('/api/trips').set('Authorization', `Bearer ${owner}`).send({ title: 'Journey test', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-10' })
  expect(created.status).toBe(201)
  const trip = created.body.trip.id as string
  const dayResponse = await request(app).post(`/api/trips/${trip}/days`).set('Authorization', `Bearer ${owner}`).send({ date: '2030-05-10', expected_revision: 0 })
  expect(dayResponse.status).toBe(201)
  const day = dayResponse.body.day.id as string
  let tripRevision = 1
  const itemIds: string[] = []
  for (const title of ['Duomo di Milano', 'Second stop']) {
    const item = await request(app).post(`/api/trip-days/${day}/items`).set('Authorization', `Bearer ${owner}`).send({ title, start_time: '10:00', duration_minutes: 60, notes: null, expected_revision: tripRevision++ })
    expect(item.status).toBe(201); itemIds.push(item.body.item.id as string)
  }
  const base = `/api/trips/${trip}/days/${day}/journey`
  expect((await request(app).get(base)).status).toBe(401)
  expect((await request(app).get(base).set('Authorization', `Bearer ${other}`)).status).toBe(404)
  const direct = await fetch(`${url}/rest/v1/trip_journeys`, { method: 'POST', headers: { apikey: key!, Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ day_id: day, trip_id: trip, user_id: users[0], itinerary_revision: tripRevision }) })
  expect(direct.ok).toBe(false)
  let version = 0
  const act = async (action: string, item_id: string | null = itemIds[0], expected_revision = version) => request(app).post(base).set('Authorization', `Bearer ${owner}`).send({ action, item_id, expected_revision, expected_trip_revision: tripRevision })
  const start = await act('start'); expect(start.status).toBe(200); expect(start.body.journey.current_item_id).toBe(itemIds[0])
  expect((await act('visited')).status).toBe(409)
  expect((await act('next')).status).toBe(409)
  expect((await request(app).post(base).set('Authorization', `Bearer ${other}`).send({ action: 'arrive', item_id: itemIds[0], expected_revision: 0, expected_trip_revision: tripRevision })).status).toBe(404)
  const arrivalChoice = await request(app).post(base + '/guide').set('Authorization', `Bearer ${owner}`).send({ message: "I'm at the Duomo" })
  expect(arrivalChoice.status).toBe(200); expect(arrivalChoice.body.choices).toEqual([{ id: itemIds[0], name: 'Duomo di Milano' }])
  expect((await request(app).post(base + '/guide').set('Authorization', `Bearer ${owner}`).send({ message: 'Tell me its history' })).status).toBe(409)
  const secondArrival = await act('arrive', itemIds[1]); expect(secondArrival.status).toBe(200); version = secondArrival.body.journey.revision as number
  expect(secondArrival.body.journey.current_item_id).toBe(itemIds[1])
  expect(secondArrival.body.journey.progress[itemIds[1]]).toBe('arrived')
  const arrived = await act('arrive'); expect(arrived.status).toBe(200); version = arrived.body.journey.revision as number
  expect(arrived.body.journey.progress[itemIds[1]]).toBeUndefined()
  expect((await act('skip', itemIds[0], 0)).status).toBe(409)
  const resumed = await request(app).get(base).set('Authorization', `Bearer ${owner}`)
  expect(resumed.body.journey.progress[itemIds[0]]).toBe('arrived')
  const guide = await request(app).post(base + '/guide').set('Authorization', `Bearer ${owner}`).send({ message: 'Tell me its history' })
  expect(guide.status).toBe(200); expect(guide.body.grounded).toBe(false)
  const visited = await act('visited'); expect(visited.status).toBe(200); version = visited.body.journey.revision as number
  const next = await act('next'); expect(next.status).toBe(200); version = next.body.journey.revision as number
  expect(next.body.journey.current_item_id).toBe(itemIds[1])
  const edit = await request(app).delete(`/api/trip-items/${itemIds[1]}`).set('Authorization', `Bearer ${owner}`).send({ expected_revision: tripRevision })
  expect(edit.status).toBe(204); tripRevision++
  expect((await request(app).get(base).set('Authorization', `Bearer ${owner}`)).body.itineraryChanged).toBe(true)
  expect((await act('arrive', itemIds[1])).status).toBe(409)
  const reconcile = await act('resume', null); expect(reconcile.status).toBe(200)
  expect(reconcile.body.journey.current_item_id).toBeNull()
  expect(reconcile.body.journey.progress[itemIds[0]]).toBe('visited')
  const otherRead = await fetch(`${url}/rest/v1/trip_journeys?day_id=eq.${day}`, { headers: { apikey: key!, Authorization: `Bearer ${other}` } })
  expect(await otherRead.json()).toEqual([])
})
