import type { SupabaseClient } from '@supabase/supabase-js'
import { listFavorites } from './favorite-service'

it('limits saved-place queries to the selected destination area before pagination', async () => {
  const filters: { field: string; direction: 'min' | 'max'; value: number }[] = []
  const query = {
    select: jest.fn(), eq: jest.fn(), gte: jest.fn(), lte: jest.fn(), order: jest.fn(),
    range: jest.fn().mockResolvedValue({ data: [], error: null }),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.gte.mockImplementation((field: string, value: number) => { filters.push({ field, direction: 'min', value }); return query })
  query.lte.mockImplementation((field: string, value: number) => { filters.push({ field, direction: 'max', value }); return query })
  query.order.mockReturnValue(query)
  const db = { from: jest.fn().mockReturnValue(query) } as unknown as SupabaseClient
  await listFavorites(db, 'user-a', 1, { latitude: 41.39, longitude: 2.17 })
  expect(query.eq).toHaveBeenCalledWith('user_id', 'user-a')
  expect(query.range).toHaveBeenCalledWith(0, 50)
  const north = filters.find(value => value.field === 'latitude' && value.direction === 'max')?.value
  const west = filters.find(value => value.field === 'longitude' && value.direction === 'min')?.value
  expect(north).toBeLessThan(48.86) // Paris cannot enter a Barcelona query.
  expect(west).toBeLessThan(2.17)
})
