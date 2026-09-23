import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'
import { getPlaceDetails } from '../services/place-service'

jest.mock('../services/place-service', () => {
  const actual = jest.requireActual('../services/place-service') as typeof import('../services/place-service')
  return { ...actual, getPlaceDetails: jest.fn() }
})

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('Favorite CRUD tests require local loopback Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `favorite-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string }
  if (!response.ok || !data.access_token) throw new Error('Local favorite signup failed.')
  return data.access_token
}

describe('saved places with real local Supabase', () => {
  it('saves verified provider fields for only the caller and rejects direct writes', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    jest.mocked(getPlaceDetails).mockResolvedValue({
      external_place_id: 'geo-place-1', name: 'Sagrada Familia', latitude: 41.4036,
      longitude: 2.1744, category: 'tourism.sights', address: 'Barcelona, Spain',
    })
    const [alice, bob] = await Promise.all([signup(), signup()])
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
    expect((await request(app).post('/api/favorites').send({ place_id: 'geo-place-1' })).status).toBe(401)
    const saved = await request(app).post('/api/favorites').set(auth(alice)).send({ place_id: 'geo-place-1' })
    expect(saved.status).toBe(201)
    expect(saved.body.favorite).toMatchObject({ external_place_id: 'geo-place-1', name: 'Sagrada Familia', provider: 'geoapify', source_name: 'openstreetmap' })
    const favoriteId = saved.body.favorite.id as string
    expect(jest.mocked(getPlaceDetails)).toHaveBeenCalledWith('geo-place-1')
    expect((await request(app).get('/api/favorites').set(auth(alice))).body.favorites).toEqual([expect.objectContaining({ id: favoriteId })])
    expect((await request(app).get('/api/favorites').set(auth(bob))).body.favorites).toEqual([])
    expect((await request(app).delete(`/api/favorites/${favoriteId}`).set(auth(bob))).status).toBe(404)
    const direct = await fetch(`${localUrl}/rest/v1/favorites`, {
      method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${alice}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: randomUUID(), external_place_id: 'fake', name: 'fake', latitude: 0, longitude: 0, retrieved_at: new Date().toISOString() }),
    })
    expect(direct.status).toBe(403)
    expect((await request(app).delete(`/api/favorites/${favoriteId}`).set(auth(alice))).status).toBe(204)
    expect((await request(app).get('/api/favorites').set(auth(alice))).body.favorites).toEqual([])
  })
})
