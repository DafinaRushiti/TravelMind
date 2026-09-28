import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from './authenticated-api'

export interface Favorite { id: string; external_place_id: string; name: string; address: string | null; category: string | null }

/** Load the bounded collection once so search includes every page, then paginate locally. */
export async function listAllFavorites(session: Session, tripId: string, signal?: AbortSignal) {
  const favorites: Favorite[] = []
  for (let page = 1; page <= 100; page++) {
    const result = await authenticatedRequest<{ favorites: Favorite[]; hasMore: boolean }>(session, `/api/favorites?page=${page}${tripId ? `&trip_id=${encodeURIComponent(tripId)}` : ''}`, { signal })
    favorites.push(...result.favorites)
    if (!result.hasMore) return favorites
  }
  throw new Error('Your collection is too large to search at once. Choose a trip city and try again.')
}
