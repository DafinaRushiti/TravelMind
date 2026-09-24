import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getPlaceDetails } from './place-service'
import { destinationBounds, type DestinationCenter } from './destination-service'

const favoriteSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), provider: z.literal('geoapify'),
  external_place_id: z.string(), name: z.string(), latitude: z.number(), longitude: z.number(),
  category: z.string().nullable(), address: z.string().nullable(), source_name: z.literal('openstreetmap'),
  retrieved_at: z.string(), created_at: z.string(),
})

export class FavoriteServiceError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'UNAVAILABLE') { super(code) }
}

function parseFavorite(data: unknown) {
  const parsed = favoriteSchema.safeParse(data)
  if (!parsed.success) throw new FavoriteServiceError('UNAVAILABLE')
  return parsed.data
}

export async function listFavorites(db: SupabaseClient, userId: string, page: number, center?: DestinationCenter) {
  const from = (page - 1) * 50
  let query = db.from('favorites').select('*').eq('user_id', userId)
  if (center) {
    const bounds = destinationBounds(center)
    query = query.gte('latitude', bounds.south).lte('latitude', bounds.north)
    if (bounds.west >= -180 && bounds.east <= 180) query = query.gte('longitude', bounds.west).lte('longitude', bounds.east)
  }
  const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + 50)
  if (error || !Array.isArray(data)) throw new FavoriteServiceError('UNAVAILABLE')
  return { favorites: data.slice(0, 50).map(parseFavorite), page, hasMore: data.length > 50 }
}

export async function getFavorite(db: SupabaseClient, userId: string, id: string) {
  const { data, error } = await db.from('favorites').select('*').eq('id', id).eq('user_id', userId).maybeSingle()
  if (error) throw new FavoriteServiceError('UNAVAILABLE')
  if (!data) throw new FavoriteServiceError('NOT_FOUND')
  return parseFavorite(data)
}

export async function saveFavorite(db: SupabaseClient, placeId: string) {
  const details = await getPlaceDetails(placeId)
  const { data, error } = await db.rpc('save_favorite', {
    p_external_place_id: details.external_place_id, p_name: details.name,
    p_latitude: details.latitude, p_longitude: details.longitude,
    p_category: details.category, p_address: details.address,
  })
  if (error) throw new FavoriteServiceError('UNAVAILABLE')
  return parseFavorite(data)
}

export async function deleteFavorite(db: SupabaseClient, id: string) {
  const { data, error } = await db.rpc('delete_favorite', { p_id: id })
  if (error?.message === 'FAVORITE_NOT_FOUND') throw new FavoriteServiceError('NOT_FOUND')
  if (error || data !== true) throw new FavoriteServiceError('UNAVAILABLE')
}
