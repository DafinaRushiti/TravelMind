import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'
import { getPlaceDetails } from '../services/place-service'
import * as destinationService from '../services/destination-service'

jest.mock('../services/place-service', () => {
  const actual = jest.requireActual('../services/place-service') as typeof import('../services/place-service')
  return { ...actual, getPlaceDetails: jest.fn() }
})

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('Itinerary place tests require local loopback Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey
async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `place-stop-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string }
  if (!response.ok || !data.access_token) throw new Error('Local place-stop signup failed.')
  return data.access_token
}

describe('verified places in itineraries', () => {
  it('adds a provider-backed stop atomically and keeps it after unsaving the favorite', async () => {
    const destination = jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    jest.mocked(getPlaceDetails).mockResolvedValue({
      external_place_id: 'poi-1', name: 'Sagrada Familia', latitude: 41.4036,
      longitude: 2.1744, category: 'tourism.sights', address: 'Barcelona, Spain',
    })
    const [alice, bob] = await Promise.all([signup(), signup()])
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
    const trip = await request(app).post('/api/trips').set(auth(alice)).send({
      title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain',
      destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-03',
    })
    const tripId = trip.body.trip.id as string
    const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth(alice)).send({ date: '2026-10-01', expected_revision: 0 })
    const dayId = day.body.day.id as string
    expect((await request(app).post(`/api/trip-days/${dayId}/places`).set(auth(bob)).send({ place_id: 'poi-1', expected_revision: 1 })).status).toBe(404)
    const added = await request(app).post(`/api/trip-days/${dayId}/places`).set(auth(alice)).send({ place_id: 'poi-1', expected_revision: 1 })
    expect(added.status).toBe(201)
    expect(added.body.item).toMatchObject({ title: 'Sagrada Familia', position: 0, place_provider: 'geoapify', external_place_id: 'poi-1', place_source: 'openstreetmap' })
    expect((await request(app).post(`/api/trip-days/${dayId}/places`).set(auth(alice)).send({ place_id: 'poi-1', expected_revision: 1 })).status).toBe(409)
    jest.mocked(getPlaceDetails).mockResolvedValueOnce({ external_place_id: 'poi-paris', name: 'Paris museum', latitude: 48.86, longitude: 2.34, category: 'tourism.sights', address: 'Paris' })
    const outside = await request(app).post(`/api/trip-days/${dayId}/places`).set(auth(alice)).send({ place_id: 'poi-paris', expected_revision: 2 })
    expect(outside.status).toBe(422)
    expect(outside.body.error.code).toBe('PLACE_OUTSIDE_DESTINATION')
    const saved = await request(app).post('/api/favorites').set(auth(alice)).send({ place_id: 'poi-1' })
    expect(saved.status).toBe(201)
    expect((await request(app).delete(`/api/favorites/${saved.body.favorite.id}`).set(auth(alice))).status).toBe(204)
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(alice))
    expect(itinerary.body).toMatchObject({ trip: { revision: 2 }, days: [{ items: [{ external_place_id: 'poi-1', place_latitude: 41.4036, place_longitude: 2.1744 }] }] })
    destination.mockRestore()
  })
})
