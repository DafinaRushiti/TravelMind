import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) throw new Error('New-trip proposal tests require local loopback Supabase credentials.')
const localUrl = apiUrl
const publicKey = anonKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, { method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `proposal-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }) })
  const data = await response.json() as { access_token?: string; user?: { id: string } }
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local signup failed.')
  return { id: data.user.id, token: data.access_token }
}
async function rpc(token: string, name: string, payload: Record<string, unknown>) {
  return fetch(`${localUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
}
const operation = { placeId: 'geo-test-1', name: 'Verified test place', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona', startTime: '09:00', durationMinutes: 60 }
const payload = { p_title: 'Barcelona test', p_destination_name: 'Barcelona', p_destination_country: 'Spain', p_destination_timezone: 'Europe/Madrid', p_start_date: '2028-02-28', p_end_date: '2028-03-01', p_day_date: '2028-02-29', p_operations: [operation] }

describe('new-trip proposal ownership and atomic confirmation (local Supabase)', () => {
  it('stores and applies five ordered stops on one verified trip day', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const operations = Array.from({ length: 5 }, (_, index) => ({ ...operation, placeId: `five-stop-${index}`, name: `Stop ${index + 1}`, dayDate: '2028-02-28', startTime: `${String(8 + index * 2).padStart(2, '0')}:00` }))
    const args = { ...payload, p_day_date: undefined, p_operations: operations }
    const created = await rpc(alice.token, 'create_ai_multi_day_trip_proposal', args)
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string }
    const applied = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(applied.status).toBe(200)
    const tripId = (await applied.json() as { trip_id: string }).trip_id
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set('Authorization', `Bearer ${alice.token}`)
    expect(itinerary.body.days[0].items.map((item: { title: string }) => item.title)).toEqual(['Stop 1', 'Stop 2', 'Stop 3', 'Stop 4', 'Stop 5'])
    const tooMany = await rpc(alice.token, 'create_ai_multi_day_trip_proposal', { ...args, p_operations: [...operations, { ...operations[0], placeId: 'sixth-stop', name: 'Sixth stop', startTime: '18:00' }] })
    expect(tooMany.ok).toBe(true)
  })
  it('confirms twenty-four stops across three days without the old daily or trip cap', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const operations = ['2028-02-28', '2028-02-29', '2028-03-01'].flatMap((dayDate, dayIndex) => Array.from({ length: 8 }, (_, index) => ({ ...operation, placeId: `flexible-${dayIndex}-${index}`, dayDate, startTime: `${String(8 + index).padStart(2, '0')}:00`, durationMinutes: 30 })))
    const result = await rpc(alice.token, 'create_ai_multi_day_trip_proposal', { ...payload, p_day_date: undefined, p_operations: operations })
    expect(result.ok).toBe(true)
    const proposal = await result.json() as { id: string }
    const applied = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(applied.ok).toBe(true)
    const tripId = (await applied.json() as { trip_id: string }).trip_id
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set('Authorization', `Bearer ${alice.token}`)
    expect(itinerary.body.days.map((day: { items: unknown[] }) => day.items.length)).toEqual([8, 8, 8])
  })
  it('preserves exact user-reported fixed stops in a multi-day confirmation', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const operations = [{ ...operation, dayDate: '2028-02-28' }, { ...operation, placeId: 'geo-test-2', name: 'Park', dayDate: '2028-02-29', startTime: '11:00' }]
    const fixed = [{ dayDate: '2028-02-28', placeId: operation.placeId, startTime: '09:00', durationMinutes: 60 }]
    const args = { ...payload, p_day_date: undefined, p_operations: operations, p_fixed_commitments: fixed }
    const mismatched = await rpc(alice.token, 'create_ai_multi_day_trip_proposal_with_commitments', { ...args, p_fixed_commitments: [{ ...fixed[0], startTime: '10:00' }] })
    expect(mismatched.ok).toBe(false)
    const created = await rpc(alice.token, 'create_ai_multi_day_trip_proposal_with_commitments', args)
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string; fixed_commitments: unknown[] }
    expect(proposal.fixed_commitments).toEqual(fixed)
    expect((await rpc(bob.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })).ok).toBe(false)
    const applied = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(applied.status).toBe(200)
    const tripId = (await applied.json() as { trip_id: string }).trip_id
    const itinerary = await request(app).get(`/api/trips/${tripId}/itinerary`).set('Authorization', `Bearer ${alice.token}`)
    expect(itinerary.body.days[0].items[0]).toMatchObject({ title: operation.name, is_fixed: true, start_time: '09:00:00' })
    expect(itinerary.body.days[1].items[0]).toMatchObject({ title: 'Park', is_fixed: false })
    const foreign = await rpc(bob.token, 'set_trip_item_fixed', { p_item_id: itinerary.body.days[1].items[0].id, p_expected_revision: 1, p_is_fixed: true })
    expect(foreign.ok).toBe(false)
  })
  it('atomically creates stops on two days and returns one trip on retry', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const operations = [{ ...operation, dayDate: '2028-02-28' }, { ...operation, placeId: 'geo-test-2', name: 'Second place', dayDate: '2028-02-29', startTime: '11:00' }]
    const created = await rpc(alice.token, 'create_ai_multi_day_trip_proposal', { ...payload, p_day_date: undefined, p_operations: operations })
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string }
    expect((await rpc(bob.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })).ok).toBe(false)
    const first = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(first.status).toBe(200)
    const applied = await first.json() as { trip_id: string }
    expect((await (await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })).json() as { trip_id: string }).trip_id).toBe(applied.trip_id)
    const itinerary = await request(app).get(`/api/trips/${applied.trip_id}/itinerary`).set('Authorization', `Bearer ${alice.token}`)
    expect(itinerary.body.days.map((day: { items: unknown[] }) => day.items.length)).toEqual([1, 1, 0])
    expect(itinerary.body.days[0].items[0]).toMatchObject({ external_place_id: 'geo-test-1', position: 0 })
    expect(itinerary.body.days[1].items[0]).toMatchObject({ external_place_id: 'geo-test-2', position: 0 })
  })

  it('rejects duplicate multi-day places and rolls back a failed later stop', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const duplicate = await rpc(alice.token, 'create_ai_multi_day_trip_proposal', { ...payload, p_day_date: undefined, p_operations: [{ ...operation, dayDate: '2028-02-28' }, { ...operation, dayDate: '2028-02-29' }] })
    expect(duplicate.ok).toBe(false)
    const created = await rpc(alice.token, 'create_ai_multi_day_trip_proposal', { ...payload, p_day_date: undefined, p_operations: [{ ...operation, dayDate: '2028-02-28' }, { ...operation, placeId: 'geo-test-2', dayDate: '2028-02-29', category: '' }] })
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string }
    expect((await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })).ok).toBe(false)
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${alice.token}`)).body.trips).toEqual([])
  })
  it('creates all days and accepted stops once, hides the proposal from another user, and returns the same trip on retry', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const [alice, bob] = await Promise.all([signup(), signup()])
    const created = await rpc(alice.token, 'create_ai_new_trip_proposal', payload)
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string; status: string; trip_id: string | null }
    expect(proposal).toMatchObject({ status: 'pending', trip_id: null })
    const hidden = await request(app).get(`/api/ai/new-trip/proposals/${proposal.id}`).set('Authorization', `Bearer ${bob.token}`)
    expect(hidden.status).toBe(404)
    const denied = await rpc(bob.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(denied.ok).toBe(false)
    const first = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(first.status).toBe(200)
    const applied = await first.json() as { trip_id: string; status: string }
    expect(applied.status).toBe('applied')
    const repeated = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect((await repeated.json() as { trip_id: string }).trip_id).toBe(applied.trip_id)
    const itinerary = await request(app).get(`/api/trips/${applied.trip_id}/itinerary`).set('Authorization', `Bearer ${alice.token}`)
    expect(itinerary.status).toBe(200)
    expect(itinerary.body.days.map((day: { date: string }) => day.date)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01'])
    expect(itinerary.body.days[1].items).toEqual([expect.objectContaining({ title: 'Verified test place', external_place_id: 'geo-test-1', start_time: '09:00:00', position: 0 })])
    expect((await request(app).get(`/api/trips/${applied.trip_id}`).set('Authorization', `Bearer ${bob.token}`)).status).toBe(404)
  })

  it('rejects invalid operations without creating a trip', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const invalid = await rpc(alice.token, 'create_ai_new_trip_proposal', { ...payload, p_operations: [{ ...operation, durationMinutes: 0 }] })
    expect(invalid.ok).toBe(false)
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${alice.token}`)).body.trips).toEqual([])
  })

  it('rolls back a trip and all days when inserting an accepted stop fails', async () => {
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    // The proposal validator accepts an empty category, but the trip-item
    // constraint rejects it after trip/day creation has begun.
    const created = await rpc(alice.token, 'create_ai_new_trip_proposal', { ...payload, p_operations: [{ ...operation, category: '' }] })
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string }
    const applied = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(applied.ok).toBe(false)
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${alice.token}`)).body.trips).toEqual([])
    const pending = await request(app).get(`/api/ai/new-trip/proposals/${proposal.id}`).set('Authorization', `Bearer ${alice.token}`)
    expect(pending.body.proposal).toMatchObject({ status: 'pending', trip_id: null })
  })

  it('does not apply an expired proposal or create a trip', async () => {
    if (!serviceKey) throw new Error('Expiry test requires the local service-role fixture key.')
    process.env.SUPABASE_URL = localUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = publicKey
    const alice = await signup()
    const created = await rpc(alice.token, 'create_ai_new_trip_proposal', payload)
    expect(created.status).toBe(200)
    const proposal = await created.json() as { id: string }
    const expired = await fetch(`${localUrl}/rest/v1/ai_new_trip_proposals?id=eq.${proposal.id}`, {
      method: 'PATCH', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ expires_at: '2000-01-01T00:00:00Z' }),
    })
    expect(expired.status).toBe(200)
    const applied = await rpc(alice.token, 'apply_ai_new_trip_proposal', { p_proposal_id: proposal.id })
    expect(applied.ok).toBe(false)
    expect((await applied.json() as { message: string }).message).toBe('AI_NEW_TRIP_EXPIRED')
    expect((await request(app).get('/api/trips').set('Authorization', `Bearer ${alice.token}`)).body.trips).toEqual([])
  })
})
