import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getPlaceDetails, PlaceProviderError } from './place-service'

const responseSchema = z.object({ photos: z.array(z.object({
  alt: z.string().max(500).optional(), photographer: z.string().min(1).max(200),
  photographer_url: z.string().url(), url: z.string().url(),
  src: z.object({ landscape: z.string().url(), large: z.string().url() }),
})).max(15) })
const imageSchema = z.object({ url: z.string().url(), alt: z.string(), credit: z.string(), sourceUrl: z.string().url(), creditUrl: z.string().url(), label: z.string() }).strict()
export type PlaceImage = z.infer<typeof imageSchema>
type CacheEntry = { value: PlaceImage | null; expires: number }
const cache = new Map<string, CacheEntry>()
const pending = new Map<string, Promise<PlaceImage | null>>()
const metrics = { memoryHits: 0, sharedHits: 0, misses: 0, upstreamCalls: 0, joined: 0 }
export function pexelsCacheMetrics() { return { ...metrics } }

function choice(value: string, length: number): number {
  return [...value].reduce((total, character) => (total * 31 + character.charCodeAt(0)) >>> 0, 0) % length
}

function sharedClient() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) : null
}

async function readShared(cacheKey: string): Promise<CacheEntry | undefined> {
  const db = sharedClient()
  if (!db) return undefined
  try {
  const { data, error } = await db.from('pexels_photo_cache').select('image,expires_at').eq('cache_key', cacheKey).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (error || !data) return undefined
  const parsed = data.image == null ? null : imageSchema.safeParse(data.image)
  if (parsed && !parsed.success) return undefined
  const expires = Date.parse(data.expires_at as string)
  if (!Number.isFinite(expires)) return undefined
  return { value: parsed ? parsed.data : null, expires }
  } catch { return undefined }
}

async function writeShared(cacheKey: string, entry: CacheEntry) {
  const db = sharedClient()
  if (!db) return
  // Cache outages must not hide otherwise usable photographs.
  try { await db.from('pexels_photo_cache').upsert({ cache_key: cacheKey, image: entry.value, expires_at: new Date(entry.expires).toISOString(), updated_at: new Date().toISOString() }) }
  catch { /* In-memory cache still serves this request. */ }
}

async function cachedImage(cacheKey: string, search: () => Promise<PlaceImage | null>): Promise<PlaceImage | null> {
  const local = cache.get(cacheKey)
  if (local && local.expires > Date.now()) { metrics.memoryHits++; return local.value }
  const existing = pending.get(cacheKey)
  if (existing) { metrics.joined++; return existing }
  const work = (async () => {
    const shared = await readShared(cacheKey)
    if (shared) { metrics.sharedHits++; cache.set(cacheKey, shared); return shared.value }
    metrics.misses++
    const value = await search()
    const entry = { value, expires: Date.now() + (value ? 24 : 1) * 60 * 60 * 1000 }
    if (cache.size >= 200) cache.delete(cache.keys().next().value as string)
    cache.set(cacheKey, entry)
    await writeShared(cacheKey, entry)
    return value
  })()
  pending.set(cacheKey, work)
  try { return await work } finally { pending.delete(cacheKey) }
}

export async function getPexelsPlaceImage(placeId: string): Promise<PlaceImage | null> {
  const key = process.env.PEXELS_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  return cachedImage(`city-inspiration-v2:${placeId}`, async () => {
    const place = await getPlaceDetails(placeId)
    const location = place.address?.split(',').slice(-2).map(part => part.trim().replace(/^\d+\s+/, '')).filter(Boolean).join(', ')
    if (!location) return null
    return searchImage(placeId, `${location} city travel`, location, key)
  })
}

export async function getPexelsDestinationImage(name: string, country: string | null): Promise<PlaceImage | null> {
  const key = process.env.PEXELS_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const location = [name.trim(), country?.trim()].filter(Boolean).join(', ')
  const cacheKey = `destination:${location.toLowerCase()}`
  return cachedImage(cacheKey, () => searchImage(cacheKey, `${location} city travel`, location, key))
}

async function searchImage(cacheKey: string, query: string, location: string, key: string): Promise<PlaceImage | null> {
  const url = new URL('https://api.pexels.com/v1/search')
  url.searchParams.set('query', query)
  url.searchParams.set('orientation', 'landscape')
  url.searchParams.set('size', 'medium')
  url.searchParams.set('per_page', '15')
  let response: Response
  try { metrics.upstreamCalls++; response = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(5000) }) }
  catch { throw new PlaceProviderError('UNAVAILABLE') }
  if (!response.ok) throw new PlaceProviderError('UNAVAILABLE')
  const parsed = responseSchema.safeParse(await response.json() as unknown)
  if (!parsed.success) throw new PlaceProviderError('UNAVAILABLE')
  const photo = parsed.data.photos.length ? parsed.data.photos[choice(cacheKey, parsed.data.photos.length)] : undefined
  return photo ? { url: photo.src.landscape || photo.src.large, alt: `Travel inspiration for ${location}`,
    credit: photo.photographer, sourceUrl: photo.url, creditUrl: photo.photographer_url, label: `Travel inspiration for ${location}` } : null
}
