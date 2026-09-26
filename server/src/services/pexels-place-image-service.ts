import { z } from 'zod'
import { getPlaceDetails, PlaceProviderError } from './place-service'

const responseSchema = z.object({ photos: z.array(z.object({
  alt: z.string().max(500).optional(), photographer: z.string().min(1).max(200),
  photographer_url: z.string().url(), url: z.string().url(),
  src: z.object({ landscape: z.string().url(), large: z.string().url() }),
})).max(15) })
export interface PlaceImage { url: string; alt: string; credit: string; sourceUrl: string; creditUrl: string; label: string }
const cache = new Map<string, { value: PlaceImage | null; expires: number }>()

function choice(value: string, length: number): number {
  return [...value].reduce((total, character) => (total * 31 + character.charCodeAt(0)) >>> 0, 0) % length
}

export async function getPexelsPlaceImage(placeId: string): Promise<PlaceImage | null> {
  const key = process.env.PEXELS_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const cached = cache.get(placeId)
  if (cached && cached.expires > Date.now()) return cached.value
  const place = await getPlaceDetails(placeId)
  const location = place.address?.split(',').slice(-2).map(part => part.trim()).filter(Boolean).join(', ') || place.name
  return searchImage(placeId, `${place.name} ${location} travel`, location, key)
}

export async function getPexelsDestinationImage(name: string, country: string | null): Promise<PlaceImage | null> {
  const key = process.env.PEXELS_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const location = [name.trim(), country?.trim()].filter(Boolean).join(', ')
  const cacheKey = `destination:${location.toLowerCase()}`
  const cached = cache.get(cacheKey)
  if (cached && cached.expires > Date.now()) return cached.value
  return searchImage(cacheKey, `${location} city travel`, location, key)
}

async function searchImage(cacheKey: string, query: string, location: string, key: string): Promise<PlaceImage | null> {
  const url = new URL('https://api.pexels.com/v1/search')
  url.searchParams.set('query', query)
  url.searchParams.set('orientation', 'landscape')
  url.searchParams.set('size', 'medium')
  url.searchParams.set('per_page', '15')
  let response: Response
  try { response = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(5000) }) }
  catch { throw new PlaceProviderError('UNAVAILABLE') }
  if (!response.ok) throw new PlaceProviderError('UNAVAILABLE')
  const parsed = responseSchema.safeParse(await response.json() as unknown)
  if (!parsed.success) throw new PlaceProviderError('UNAVAILABLE')
  const photo = parsed.data.photos.length ? parsed.data.photos[choice(cacheKey, parsed.data.photos.length)] : undefined
  const value = photo ? { url: photo.src.landscape || photo.src.large, alt: photo.alt || `Travel inspiration for ${location}`,
    credit: photo.photographer, sourceUrl: photo.url, creditUrl: photo.photographer_url, label: `Travel inspiration for ${location}` } : null
  if (cache.size >= 200) cache.delete(cache.keys().next().value as string)
  cache.set(cacheKey, { value, expires: Date.now() + (value ? 24 : 1) * 60 * 60 * 1000 })
  return value
}
