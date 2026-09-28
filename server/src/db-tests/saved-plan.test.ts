import { randomUUID } from 'node:crypto'
const api = process.env.LOCAL_SUPABASE_URL
const key = process.env.LOCAL_SUPABASE_ANON_KEY
if (!api || !key || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api)) throw new Error('Local Supabase only')
async function signup() {
  const result = await fetch(`${api}/auth/v1/signup`, { method: 'POST', headers: { apikey: key!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `saved-plan-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }) })
  const body = await result.json() as { access_token: string }
  if (!result.ok || !body.access_token) throw new Error('Local signup failed')
  return body.access_token
}
async function rpc(token: string, name: string, value: object) {
  const result = await fetch(`${api}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
  return { status: result.status, body: await result.json() as Record<string, unknown> }
}
async function select(token: string, table: string, query: string) {
  const result = await fetch(`${api}/rest/v1/${table}?${query}`, { headers: { apikey: key!, Authorization: `Bearer ${token}` } })
  return await result.json() as Record<string, unknown>[]
}
it('reviews active and future days atomically while retaining journey progress and rejecting stale or reordered reviews', async () => {
  const owner = await signup()
  const stranger = await signup()
  const trip = await rpc(owner, 'create_trip', { p_title: 'Active additions test', p_destination_name: 'Pristina', p_destination_country: 'Kosovo', p_destination_timezone: 'Europe/Belgrade', p_start_date: '2026-10-01', p_end_date: '2026-10-02' })
  const tripId = trip.body.id as string
  const day1 = await rpc(owner, 'create_trip_day', { p_trip_id: tripId, p_expected_revision: 0, p_date: '2026-10-01' })
  const day2 = await rpc(owner, 'create_trip_day', { p_trip_id: tripId, p_expected_revision: 1, p_date: '2026-10-02' })
  const firstId = day1.body.id as string
  const secondId = day2.body.id as string
  const first = await rpc(owner, 'create_trip_item', { p_day_id: firstId, p_expected_revision: 2, p_title: 'Visited park', p_start_time: '07:00', p_duration_minutes: 30, p_notes: null })
  const second = await rpc(owner, 'create_trip_item', { p_day_id: firstId, p_expected_revision: 3, p_title: 'Current park', p_start_time: '08:00', p_duration_minutes: 30, p_notes: null })
  const firstItem = first.body.id as string
  const secondItem = second.body.id as string
  const advance = (action: string, expectedRevision: number, itemId: string | null) => rpc(owner, 'advance_trip_journey', { p_trip_id: tripId, p_day_id: firstId, p_action: action, p_item_id: itemId, p_expected_revision: expectedRevision, p_expected_trip_revision: 4 })
  expect((await advance('start', 0, null)).status).toBe(200)
  expect((await advance('arrive', 0, firstItem)).status).toBe(200)
  expect((await advance('visited', 1, firstItem)).status).toBe(200)
  const next = await advance('next', 2, firstItem)
  expect(next.status).toBe(200)
  const visit = (itemId: string | null, name: string, time: string) => ({ item_id: itemId, place_id: itemId ?? name, name, start_time: time, duration_minutes: 30, latitude: 42.66, longitude: 21.16, category: 'tourism.sights', address: 'Pristina' })
  const snapshot = { revision: next.body.revision, current_item_id: secondItem, progress: next.body.progress }
  const days: { day_id: string; day_date: string; journey: { revision: unknown; current_item_id: string; progress: unknown } | null; full_schedule: ReturnType<typeof visit>[] }[] = [
    { day_id: firstId, day_date: '2026-10-01', journey: snapshot, full_schedule: [visit(firstItem, 'Visited park', '07:00'), visit(secondItem, 'Current park', '08:00'), visit(null, 'new-active', '09:00')] },
    { day_id: secondId, day_date: '2026-10-02', journey: null, full_schedule: [visit(null, 'new-future', '09:00')] },
  ]
  const create = (draft = days) => rpc(owner, 'create_saved_plan_proposal', { p_trip_id: tripId, p_base_revision: 4, p_days: draft })
  const pending = await create()
  expect(pending.status).toBe(200)
  const proposalId = pending.body.id as string
  expect(await select(owner, 'trip_items', `trip_day_id=eq.${firstId}&select=id`)).toHaveLength(2)
  expect(await select(owner, 'trip_items', `trip_day_id=eq.${secondId}&select=id`)).toHaveLength(0)
  const reordered = structuredClone(days)
  reordered[0].full_schedule = [visit(firstItem, 'Visited park', '07:00'), visit(null, 'new-before-current', '07:40'), visit(secondItem, 'Current park', '08:00')]
  expect((await create(reordered)).status).toBeGreaterThanOrEqual(400)
  const missingSnapshot = structuredClone(days)
  missingSnapshot[0].journey = null
  expect((await create(missingSnapshot)).status).toBeGreaterThanOrEqual(400)
  expect((await rpc(stranger, 'apply_saved_plan_proposal', { p_proposal_id: proposalId })).status).toBeGreaterThanOrEqual(400)
  const skipped = await advance('skip', 3, secondItem)
  expect(skipped.status).toBe(200)
  expect((await rpc(owner, 'apply_saved_plan_proposal', { p_proposal_id: proposalId })).status).toBeGreaterThanOrEqual(400)
  expect(await select(owner, 'trip_items', `trip_day_id=eq.${secondId}&select=id`)).toHaveLength(0)
  days[0].journey = { revision: skipped.body.revision, current_item_id: secondItem, progress: skipped.body.progress }
  const fresh = await create()
  expect(fresh.status).toBe(200)
  expect((await rpc(owner, 'apply_saved_plan_proposal', { p_proposal_id: fresh.body.id })).status).toBe(200)
  expect((await rpc(owner, 'apply_saved_plan_proposal', { p_proposal_id: fresh.body.id })).status).toBe(200)
  const saved = await select(owner, 'trip_items', `trip_day_id=eq.${firstId}&order=position.asc&select=id,start_time`)
  expect(saved.map(item => item.id).slice(0, 2)).toEqual([firstItem, secondItem])
  expect(saved.map(item => item.start_time)).toEqual(['07:00:00', '08:00:00', '09:00:00'])
  const progress = await select(owner, 'trip_journeys', `day_id=eq.${firstId}&select=progress,current_item_id,revision`)
  expect(progress[0]).toEqual({ progress: skipped.body.progress, current_item_id: secondItem, revision: skipped.body.revision })
  expect(await select(owner, 'trip_items', `trip_day_id=eq.${secondId}&select=id`)).toHaveLength(1)
})
it('atomically saves two verified days, preserves existing identity and denies another user', async () => {
  const owner = await signup()
  const stranger = await signup()
  const trip = await rpc(owner, 'create_trip', { p_title: 'Saved plan test', p_destination_name: 'Pristina', p_destination_country: 'Kosovo', p_destination_timezone: 'Europe/Belgrade', p_start_date: '2026-10-01', p_end_date: '2026-10-02' })
  expect(trip.status).toBe(200)
  const tripId = trip.body.id as string
  const day1 = await rpc(owner, 'create_trip_day', { p_trip_id: tripId, p_expected_revision: 0, p_date: '2026-10-01' })
  const day2 = await rpc(owner, 'create_trip_day', { p_trip_id: tripId, p_expected_revision: 1, p_date: '2026-10-02' })
  const firstId = day1.body.id as string
  const secondId = day2.body.id as string
  const item = await rpc(owner, 'create_trip_item', { p_day_id: firstId, p_expected_revision: 2, p_title: 'Existing park', p_start_time: null, p_duration_minutes: null, p_notes: null })
  expect(item.status).toBe(200)
  const oldId = item.body.id as string
  const visit = (itemId: string | null, placeId: string, name: string, time: string) => ({ item_id: itemId, place_id: placeId, name, start_time: time, duration_minutes: 45, latitude: 42.66, longitude: 21.16, category: 'tourism.sights', address: 'Pristina' })
  const days = [
    { day_id: firstId, day_date: '2026-10-01', full_schedule: [visit(oldId, oldId, 'Existing park', '09:00'), visit(null, 'new-sight-1', 'New sight', '10:00')] },
    { day_id: secondId, day_date: '2026-10-02', full_schedule: [visit(null, 'new-sight-2', 'Second sight', '09:00')] },
  ]
  const proposal = await rpc(owner, 'create_saved_plan_proposal', { p_trip_id: tripId, p_base_revision: 3, p_days: days })
  expect(proposal.status).toBe(200)
  const proposalId = proposal.body.id as string
  expect((await rpc(stranger, 'apply_saved_plan_proposal', { p_proposal_id: proposalId })).status).toBeGreaterThanOrEqual(400)
  const applied = await rpc(owner, 'apply_saved_plan_proposal', { p_proposal_id: proposalId })
  expect(applied.status).toBe(200)
  expect(applied.body).toMatchObject({ status: 'applied', applied_revision: 4 })
  expect((await rpc(owner, 'apply_saved_plan_proposal', { p_proposal_id: proposalId })).status).toBe(200)
  const first = await select(owner, 'trip_items', `trip_day_id=eq.${firstId}&order=position.asc&select=id,title,start_time`)
  const second = await select(owner, 'trip_items', `trip_day_id=eq.${secondId}&order=position.asc&select=id,title,start_time`)
  expect(first).toHaveLength(2)
  expect(first[0].id).toBe(oldId)
  expect(first[0].start_time).toBe('09:00:00')
  expect(second).toHaveLength(1)
  expect((await select(stranger, 'ai_saved_plan_proposals', `id=eq.${proposalId}&select=id`))).toHaveLength(0)
})
