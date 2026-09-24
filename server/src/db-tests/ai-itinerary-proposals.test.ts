import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'
import { createClient } from '@supabase/supabase-js'
import { executeAiTool } from '../services/ai-tool-service'
import * as destinationService from '../services/destination-service'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!apiUrl || !anonKey || !serviceKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('AI proposal tests require loopback local Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey
const localServiceKey = serviceKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `proposal-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string; user?: { id: string } }
  if (!response.ok || !data.access_token || !data.user?.id) throw new Error('Local AI proposal signup failed.')
  return { id: data.user.id, token: data.access_token }
}

async function rpc(name: string, token: string, body: object) {
  const response = await fetch(`${localUrl}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}

const fields = { title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-02' }

describe('AI itinerary proposals (local Supabase)', () => {
  it('isolates tool proposals across real authenticated users', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const trip = await request(app).post('/api/trips').set({ Authorization: `Bearer ${alice.token}` }).send(fields)
    expect(trip.status).toBe(201)
    const tripId = trip.body.trip.id as string
    const day = await request(app).post(`/api/trips/${tripId}/days`).set({ Authorization: `Bearer ${alice.token}` }).send({ date: '2026-10-01', expected_revision: 0 })
    expect(day.status).toBe(201)
    const dayId = day.body.day.id as string
    const saved = await rpc('save_favorite', alice.token, { p_external_place_id: `poi-${randomUUID()}`, p_name: 'Museum', p_latitude: 41.4, p_longitude: 2.17, p_category: 'tourism', p_address: 'Barcelona' })
    expect(saved.status).toBe(200)
    const favoriteId = saved.body.id as string
    const db = (token: string) => createClient(localUrl, publicKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    })
    const args = { name: 'propose_saved_place_addition', arguments: {
      trip_id: tripId, day_id: dayId, favorite_id: favoriteId, expected_revision: 1, start_time: '10:30', duration_minutes: 60,
    } }
    const center = jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
    try {
      await expect(executeAiTool({ userId: bob.id, db: db(bob.token) }, args)).rejects.toThrow()
      const owned = await executeAiTool({ userId: alice.id, db: db(alice.token) }, args)
      expect(owned).toMatchObject({ tool: 'propose_saved_place_addition', proposal: { status: 'pending' } })
      if (owned.tool !== 'propose_saved_place_addition') throw new Error('Expected an owned pending proposal')
      const proposalId = owned.proposal.id
      expect((await request(app).get(`/api/ai/itinerary/proposals/${proposalId}`).set({ Authorization: `Bearer ${bob.token}` })).status).toBe(404)
      expect((await request(app).get(`/api/trips/${tripId}/itinerary`).set({ Authorization: `Bearer ${alice.token}` })).body.days[0].items).toHaveLength(0)
      const denied = await request(app).post(`/api/ai/itinerary/proposals/${proposalId}/apply`).set({ Authorization: `Bearer ${bob.token}` })
      expect(denied.status).toBe(404)
      const applied = await request(app).post(`/api/ai/itinerary/proposals/${proposalId}/apply`).set({ Authorization: `Bearer ${alice.token}` })
      expect(applied.status).toBe(200)
      expect(applied.body.proposal).toMatchObject({ id: proposalId, status: 'applied', applied_revision: 2 })
      const repeated = await request(app).post(`/api/ai/itinerary/proposals/${proposalId}/apply`).set({ Authorization: `Bearer ${alice.token}` })
      expect(repeated.body.proposal).toEqual(applied.body.proposal)
      const savedItinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set({ Authorization: `Bearer ${alice.token}` })
      expect(savedItinerary.body.days[0].items).toEqual([expect.objectContaining({ title: 'Museum', start_time: '10:30:00', duration_minutes: 60 })])
    } finally { center.mockRestore() }
  })
  it('enforces ownership, exact confirmation, one atomic apply, and direct-write denial', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
    const trip = await request(app).post('/api/trips').set(auth(alice.token)).send(fields)
    expect(trip.status).toBe(201)
    const tripId = trip.body.trip.id as string
    const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth(alice.token)).send({ date: '2026-10-01', expected_revision: 0 })
    expect(day.status).toBe(201)
    const dayId = day.body.day.id as string
    const saved = await rpc('save_favorite', alice.token, { p_external_place_id: `poi-${randomUUID()}`, p_name: 'Museum', p_latitude: 41.4, p_longitude: 2.17, p_category: 'tourism', p_address: 'Barcelona' })
    expect(saved.status).toBe(200)
    const favoriteId = saved.body.id as string
    const operations = [{ dayId, favoriteId, startTime: '09:00', durationMinutes: 90 }]

    const foreignTrip = await rpc('create_ai_itinerary_proposal', bob.token, { p_trip_id: tripId, p_base_revision: 1, p_operations: operations })
    expect(foreignTrip.status).toBe(400)
    expect(foreignTrip.body.message).toBe('TRIP_NOT_FOUND')
    const invalid = await rpc('create_ai_itinerary_proposal', alice.token, { p_trip_id: tripId, p_base_revision: 1, p_operations: [{ ...operations[0], favoriteId: randomUUID() }] })
    expect(invalid.body.message).toBe('AI_PROPOSAL_INVALID')
    const created = await rpc('create_ai_itinerary_proposal', alice.token, { p_trip_id: tripId, p_base_revision: 1, p_operations: operations })
    expect(created.status).toBe(200)
    const proposalId = created.body.id as string
    expect(created.body.status).toBe('pending')

    const bobRead = await fetch(`${localUrl}/rest/v1/ai_itinerary_proposals?select=*`, { headers: { apikey: publicKey, Authorization: `Bearer ${bob.token}` } })
    expect(await bobRead.json()).toEqual([])
    const directInsert = await fetch(`${localUrl}/rest/v1/ai_itinerary_proposals`, { method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: alice.id, trip_id: tripId, base_revision: 1, operations }) })
    expect(directInsert.status).toBe(403)
    const foreignApply = await request(app).post(`/api/ai/itinerary/proposals/${proposalId}/apply`).set(auth(bob.token))
    expect(foreignApply.status).toBe(404)
    expect((await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(alice.token))).body.days[0].items).toHaveLength(0)

    const applied = await request(app).post(`/api/ai/itinerary/proposals/${proposalId}/apply`).set(auth(alice.token))
    expect(applied.status).toBe(200)
    expect(applied.body.proposal).toMatchObject({ id: proposalId, status: 'applied', applied_revision: 2 })
    const repeated = await request(app).post(`/api/ai/itinerary/proposals/${proposalId}/apply`).set(auth(alice.token))
    expect(repeated.status).toBe(200)
    expect(repeated.body.proposal).toEqual(applied.body.proposal)
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth(alice.token))
    expect(itinerary.body.trip.revision).toBe(2)
    expect(itinerary.body.days[0].items).toEqual([expect.objectContaining({ title: 'Museum', start_time: '09:00:00', duration_minutes: 90 })])
  })

  it('rejects stale and expired proposals without changing the trip', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const auth = { Authorization: `Bearer ${alice.token}` }
    const trip = await request(app).post('/api/trips').set(auth).send(fields)
    expect(trip.status).toBe(201)
    const tripId = trip.body.trip.id as string
    const day = await request(app).post(`/api/trips/${tripId}/days`).set(auth).send({ date: '2026-10-01', expected_revision: 0 })
    expect(day.status).toBe(201)
    const saved = await rpc('save_favorite', alice.token, { p_external_place_id: `poi-${randomUUID()}`, p_name: 'Park', p_latitude: 41.4, p_longitude: 2.17, p_category: 'leisure', p_address: 'Barcelona' })
    expect(saved.status).toBe(200)
    const operations = [{ dayId: day.body.day.id as string, favoriteId: saved.body.id as string, startTime: '10:00', durationMinutes: 60 }]
    const create = () => rpc('create_ai_itinerary_proposal', alice.token, { p_trip_id: tripId, p_base_revision: 1, p_operations: operations })
    const stale = await create()
    expect(stale.status).toBe(200)
    const added = await request(app).post(`/api/trip-days/${operations[0].dayId}/items`).set(auth).send({ title: 'Lunch', start_time: null, duration_minutes: null, notes: null, expected_revision: 1 })
    expect(added.status).toBe(201)
    const staleApply = await request(app).post(`/api/ai/itinerary/proposals/${stale.body.id}/apply`).set(auth)
    expect(staleApply.status).toBe(409)
    expect(staleApply.body.error.code).toBe('AI_PROPOSAL_STALE')
    const current = await rpc('create_ai_itinerary_proposal', alice.token, { p_trip_id: tripId, p_base_revision: 2, p_operations: operations })
    expect(current.status).toBe(200)
    const expire = await fetch(`${localUrl}/rest/v1/ai_itinerary_proposals?id=eq.${current.body.id}`, { method: 'PATCH', headers: { apikey: localServiceKey, Authorization: `Bearer ${localServiceKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expires_at: '2000-01-01T00:00:00Z' }) })
    expect(expire.status).toBe(204)
    const expiredApply = await request(app).post(`/api/ai/itinerary/proposals/${current.body.id}/apply`).set(auth)
    expect(expiredApply.status).toBe(410)
    const disposable = await rpc('save_favorite', alice.token, { p_external_place_id: `poi-${randomUUID()}`, p_name: 'Cafe', p_latitude: 41.41, p_longitude: 2.18, p_category: 'catering', p_address: 'Barcelona' })
    expect(disposable.status).toBe(200)
    const rollback = await rpc('create_ai_itinerary_proposal', alice.token, { p_trip_id: tripId, p_base_revision: 2, p_operations: [operations[0], { ...operations[0], favoriteId: disposable.body.id, startTime: '12:00' }] })
    expect(rollback.status).toBe(200)
    expect((await rpc('delete_favorite', alice.token, { p_id: disposable.body.id })).status).toBe(200)
    const rollbackApply = await request(app).post(`/api/ai/itinerary/proposals/${rollback.body.id}/apply`).set(auth)
    expect(rollbackApply.status).toBe(409)
    expect(rollbackApply.body.error.code).toBe('AI_PROPOSAL_STALE')
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set(auth)
    expect(itinerary.body.trip.revision).toBe(2)
    expect(itinerary.body.days[0].items).toEqual([expect.objectContaining({ title: 'Lunch' })])
  })
})
