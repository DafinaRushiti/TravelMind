import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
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
})
