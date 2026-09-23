import { randomUUID } from 'node:crypto'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!apiUrl || !anonKey || !serviceKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('Trip schema tests require loopback LOCAL_SUPABASE_URL and local anon/service keys.')
}
const localUrl = apiUrl
const publicKey = anonKey
const fixtureKey = serviceKey

type Signup = { access_token?: string; user?: { id: string } }
async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `trip-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as Signup
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local trip test signup failed.')
  return { id: data.user.id, token: data.access_token }
}

async function table(tableName: string, method: string, key: string, body?: object, query = '?select=*') {
  const response = await fetch(`${localUrl}/rest/v1/${tableName}${query}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: await response.json() as unknown }
}

describe('trip planning structure, grants, and RLS (local Supabase)', () => {
  it('enforces ownership and denies direct writes until authorized mutation functions exist', async () => {
    const [alice, bob] = await Promise.all([signup(), signup()])
    const tripId = randomUUID()
    const dayId = randomUUID()
    const itemId = randomUUID()
    const trip = {
      id: tripId, user_id: alice.id, title: 'Barcelona', destination_name: 'Barcelona',
      destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-03',
    }
    expect((await table('trips', 'POST', fixtureKey, trip)).status).toBe(201)
    expect((await table('trip_days', 'POST', fixtureKey, { id: dayId, trip_id: tripId, date: '2026-10-01', day_number: 1 })).status).toBe(201)
    expect((await table('trip_items', 'POST', fixtureKey, { id: itemId, trip_day_id: dayId, title: 'Walk', position: 0, duration_minutes: 30 })).status).toBe(201)

    for (const [name, id] of [['trips', tripId], ['trip_days', dayId], ['trip_items', itemId]]) {
      const aliceRead = await table(name, 'GET', alice.token)
      const bobRead = await table(name, 'GET', bob.token)
      expect(aliceRead.status).toBe(200)
      expect(aliceRead.body).toEqual([expect.objectContaining({ id })])
      expect(bobRead.body).toEqual([])
      expect((await table(name, 'GET', publicKey)).status).toBe(401)
    }
    expect((await table('trips', 'POST', alice.token, { ...trip, id: randomUUID() })).status).toBe(403)
    expect((await table('trip_days', 'POST', alice.token, { trip_id: tripId, date: '2026-10-02', day_number: 2 })).status).toBe(403)
    expect((await table('trip_items', 'POST', alice.token, { trip_day_id: dayId, title: 'Other', position: 1 })).status).toBe(403)
  })

  it('rejects invalid dates, duplicate days, positions, and nonpositive durations', async () => {
    const alice = await signup()
    const tripId = randomUUID()
    const dayId = randomUUID()
    const base = { user_id: alice.id, title: 'Rome', destination_name: 'Rome', destination_timezone: 'Europe/Rome' }
    expect((await table('trips', 'POST', fixtureKey, { ...base, destination_timezone: 'Not/AZone', start_date: '2026-10-01', end_date: '2026-10-03' })).status).toBe(400)
    expect((await table('trips', 'POST', fixtureKey, { ...base, start_date: '2026-10-03', end_date: '2026-10-01' })).status).toBe(400)
    expect((await table('trips', 'POST', fixtureKey, { ...base, id: tripId, start_date: '2026-10-01', end_date: '2026-10-03' })).status).toBe(201)
    expect((await table('trip_days', 'POST', fixtureKey, { id: dayId, trip_id: tripId, date: '2026-10-01', day_number: 1 })).status).toBe(201)
    expect((await table('trip_days', 'POST', fixtureKey, { trip_id: tripId, date: '2026-10-01', day_number: 2 })).status).toBe(409)
    expect((await table('trip_items', 'POST', fixtureKey, { trip_day_id: dayId, title: 'Walk', position: 0, duration_minutes: 0 })).status).toBe(400)
    expect((await table('trip_items', 'POST', fixtureKey, { trip_day_id: dayId, title: 'Walk', position: 0, duration_minutes: 30 })).status).toBe(201)
    expect((await table('trip_items', 'POST', fixtureKey, { trip_day_id: dayId, title: 'Second', position: 0 })).status).toBe(409)
  })
})
