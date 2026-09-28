import type { Session } from '@supabase/supabase-js'
import { listAllFavorites } from './favorites'
import { authenticatedRequest } from './authenticated-api'
jest.mock('./authenticated-api', () => ({ authenticatedRequest: jest.fn() }))
it('loads later pages so collection search can include them', async () => {
  const request = jest.mocked(authenticatedRequest)
  request.mockResolvedValueOnce({ favorites: [{ id: 'first' }], hasMore: true }).mockResolvedValueOnce({ favorites: [{ id: 'later' }], hasMore: false })
  const result = await listAllFavorites({} as Session, 'trip')
  expect(result.map(place => place.id)).toEqual(['first', 'later'])
  expect(request).toHaveBeenLastCalledWith({}, '/api/favorites?page=2&trip_id=trip', { signal: undefined })
})
