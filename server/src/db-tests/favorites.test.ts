import { randomUUID } from 'node:crypto'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!apiUrl || !anonKey || !serviceKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('Favorites tests require loopback local Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey
const fixtureKey = serviceKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `favorite-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string; user?: { id: string } }
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local favorites test signup failed.')
  return { id: data.user.id, token: data.access_token }
}

async function favorites(method: string, key: string, body?: object) {
  const response = await fetch(`${localUrl}/rest/v1/favorites?select=*`, {
    method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: await response.json() as unknown }
}

describe('favorites grants, constraints, and RLS (local Supabase)', () => {
  it('isolates saved POIs and blocks direct writes', async () => {
    const [alice, bob] = await Promise.all([signup(), signup()])
    const place = {
      user_id: alice.id, external_place_id: `geo-${randomUUID()}`, name: 'Museum',
      latitude: 41.4036, longitude: 2.1744, category: 'tourism.sights',
      address: 'Barcelona', retrieved_at: new Date().toISOString(),
    }
    expect((await favorites('POST', fixtureKey, place)).status).toBe(201)
    const own = await favorites('GET', alice.token)
    expect(own.status).toBe(200)
    expect(own.body).toEqual([expect.objectContaining({ user_id: alice.id, provider: 'geoapify', source_name: 'openstreetmap' })])
    expect((await favorites('GET', bob.token)).body).toEqual([])
    expect((await favorites('GET', publicKey)).status).toBe(401)
    expect((await favorites('POST', alice.token, { ...place, external_place_id: randomUUID() })).status).toBe(403)
    expect((await favorites('POST', fixtureKey, place)).status).toBe(409)
    expect((await favorites('POST', fixtureKey, { ...place, external_place_id: randomUUID(), latitude: 100 })).status).toBe(400)
  })
})
