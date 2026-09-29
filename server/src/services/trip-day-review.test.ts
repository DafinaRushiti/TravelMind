import type { SupabaseClient } from '@supabase/supabase-js'
import { reviewTripDay } from './trip-service'

const trip = { id: '00000000-0000-4000-8000-000000000001', user_id: '00000000-0000-4000-8000-000000000002', title: 'Trip', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2026-10-01', end_date: '2026-10-03', status: 'upcoming', revision: 7, created_at: '', updated_at: '' }
function database(existing: boolean, owned = true) {
  const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn().mockResolvedValueOnce({ data: owned ? trip : null, error: null }).mockResolvedValueOnce({ data: existing ? { id: 'day' } : null, error: null }) }
  return { query, db: { from: jest.fn(() => query) } as unknown as SupabaseClient }
}
it('reviews an extension without a write and keeps its exact revision', async () => {
  const { db, query } = database(false)
  await expect(reviewTripDay(db, trip.user_id, trip.id, '2026-10-04')).resolves.toMatchObject({ date: '2026-10-04', expected_revision: 7, extend: true, old_end_date: '2026-10-03' })
  expect(query.eq).toHaveBeenCalledWith('user_id', trip.user_id)
})
it('rejects existing dates, dates before the trip, and another owner', async () => {
  await expect(reviewTripDay(database(true).db, trip.user_id, trip.id, '2026-10-02')).rejects.toMatchObject({ code: 'CONFLICT' })
  await expect(reviewTripDay(database(false).db, trip.user_id, trip.id, '2026-09-30')).rejects.toMatchObject({ code: 'INVALID_TRIP' })
  await expect(reviewTripDay(database(false, false).db, trip.user_id, trip.id, '2026-10-04')).rejects.toMatchObject({ code: 'NOT_FOUND' })
})
