import { z } from 'zod'
import { fetchProvider } from './provider-request'

export const propertiesSchema = z.object({
  place_id: z.string().min(1).max(512), name: z.preprocess(value => typeof value === 'string' ? value : undefined, z.string().min(1).max(200).optional()), lat: z.number().finite().min(-90).max(90), lon: z.number().finite().min(-180).max(180),
  name_international: z.preprocess(value => value && typeof value === 'object' ? value : undefined, z.object({ en: z.preprocess(value => typeof value === 'string' ? value : undefined, z.string().min(1).max(200).optional()), de: z.preprocess(value => typeof value === 'string' ? value : undefined, z.string().min(1).max(200).optional()), sq: z.preprocess(value => typeof value === 'string' ? value : undefined, z.string().min(1).max(200).optional()) }).optional()),
  categories: z.array(z.string().max(120)).max(30).default([]), formatted: z.string().max(300).optional(),
})
const responseSchema = z.object({ features: z.array(z.object({ properties: propertiesSchema })).max(20) })

export const placeCategories = {
  sights: 'tourism.sights', restaurants: 'catering.restaurant',
  cafes: 'catering.cafe', parks: 'leisure.park', shopping: 'commercial.shopping_mall',
  museums: 'entertainment.museum,entertainment.culture',
  beaches: 'beach',
} as const
export type PlaceCategory = keyof typeof placeCategories

function specificCategory(categories: string[]) {
  const supported = categories.filter(category => Object.values(placeCategories).some(value => value.split(',').some(parent => category === parent || category.startsWith(`${parent}.`))))
  return [...(supported.length ? supported : categories)].sort((a, b) => b.split('.').length - a.split('.').length)[0]
}

function readableName(properties: z.infer<typeof propertiesSchema>) {
  return properties.name_international?.en ?? properties.name
}

export class PlaceProviderError extends Error {
  constructor(
    public readonly code: 'UNAVAILABLE' | 'NOT_CONFIGURED' | 'NOT_FOUND',
    public readonly diagnostic?: { operation: 'search' | 'details'; reason: 'http_status' | 'invalid_response' | 'network_error'; status?: number; category?: PlaceCategory; offset?: number },
  ) { super(code) }
}

export async function searchPlaces(lon: number, lat: number, category: PlaceCategory, offset = 0) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.geoapify.com/v2/places')
  url.searchParams.set('categories', placeCategories[category])
  url.searchParams.set('filter', `circle:${lon},${lat},2000`)
  url.searchParams.set('bias', `proximity:${lon},${lat}`)
  url.searchParams.set('limit', '20')
  url.searchParams.set('lang', 'en')
  if (offset) url.searchParams.set('offset', String(offset))
  url.searchParams.set('apiKey', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new PlaceProviderError('UNAVAILABLE', { operation: 'search', reason: 'http_status', status: response.status, category, offset })
    const parsed = responseSchema.safeParse(await response.json() as unknown)
    if (!parsed.success) throw new PlaceProviderError('UNAVAILABLE', { operation: 'search', reason: 'invalid_response', category, offset })
    return { places: parsed.data.features.flatMap(({ properties }) => readableName(properties) ? [{
      id: properties.place_id, name: readableName(properties)!, ...(properties.name && properties.name !== readableName(properties) ? { originalName: properties.name } : {}), latitude: properties.lat, longitude: properties.lon,
      category: specificCategory(properties.categories) ?? placeCategories[category], address: properties.formatted ?? null,
      provider: 'Geoapify' as const, attribution: '© OpenStreetMap contributors · Geoapify',
    }] : []) }
  } catch (cause) {
    if (cause instanceof PlaceProviderError) throw cause
    throw new PlaceProviderError('UNAVAILABLE', { operation: 'search', reason: 'network_error', category, offset })
  }
}

export async function searchNamedPlaces(lon: number, lat: number, name: string) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const query = name.trim()
  if (query.length < 2 || query.length > 160) throw new PlaceProviderError('NOT_FOUND')
  const url = new URL('https://api.geoapify.com/v2/places')
  url.searchParams.set('categories', 'tourism,catering,entertainment,commercial,leisure,religion,beach')
  url.searchParams.set('name', query)
  url.searchParams.set('filter', `circle:${lon},${lat},25000`)
  url.searchParams.set('bias', `proximity:${lon},${lat}`)
  url.searchParams.set('limit', '10')
  url.searchParams.set('lang', 'en')
  url.searchParams.set('apiKey', key)
  let body: unknown
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new PlaceProviderError('UNAVAILABLE')
    body = await response.json() as unknown
  } catch { throw new PlaceProviderError('UNAVAILABLE') }
  const parsed = responseSchema.safeParse(body)
  if (!parsed.success) throw new PlaceProviderError('UNAVAILABLE')
  const normalized = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const sought = normalized(query)
  return { places: parsed.data.features.flatMap(({ properties }) => (properties.name || readableName(properties)) && [properties.name, readableName(properties)].some(candidate => candidate && (normalized(candidate).includes(sought) || sought.includes(normalized(candidate)))) ? [{
    id: properties.place_id, name: readableName(properties)!, ...(properties.name && properties.name !== readableName(properties) ? { originalName: properties.name } : {}), latitude: properties.lat, longitude: properties.lon,
    category: specificCategory(properties.categories) ?? '', address: properties.formatted ?? null,
    provider: 'Geoapify' as const, attribution: '© OpenStreetMap contributors · Geoapify',
  }] : []).slice(0, 3) }
}

export async function getPlaceDetails(placeId: string) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.geoapify.com/v2/place-details')
  url.searchParams.set('id', placeId)
  url.searchParams.set('features', 'details')
  url.searchParams.set('lang', 'en')
  url.searchParams.set('apiKey', key)
  let body: unknown
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new PlaceProviderError('UNAVAILABLE')
    body = await response.json() as unknown
  } catch { throw new PlaceProviderError('UNAVAILABLE') }
  const parsed = z.object({ features: z.array(z.object({ properties: propertiesSchema.extend({ feature_type: z.string() }) })).max(10) }).safeParse(body)
  if (!parsed.success) throw new PlaceProviderError('UNAVAILABLE')
  const details = parsed.data.features.find(feature => feature.properties.feature_type === 'details')?.properties
  // Geoapify can assign a different place_id to the details feature than the
  // Places result used in the lookup. The request ID remains our stable source ID.
  const name = details && readableName(details)
  if (!details || !name) throw new PlaceProviderError('NOT_FOUND')
  return {
    external_place_id: placeId, name, latitude: details.lat, longitude: details.lon,
    ...([details.name, details.name_international?.en, details.name_international?.de, details.name_international?.sq].some(value => value && value !== name) ? { alternateNames: [...new Set([details.name, details.name_international?.en, details.name_international?.de, details.name_international?.sq].filter((value): value is string => Boolean(value)))] } : {}),
    category: specificCategory(details.categories) ?? null, address: details.formatted ?? null,
  }
}

const guideDetailsSchema = z.object({ features: z.array(z.object({ properties: propertiesSchema.extend({
  feature_type: z.string(), description: z.string().max(5000).optional(), website: z.string().url().optional(),
}) })).max(10) })

export async function getGuidePlaceDetails(placeId: string, name: string, latitude: number, longitude: number) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) return null
  const url = new URL('https://api.geoapify.com/v2/place-details')
  url.searchParams.set('id', placeId)
  url.searchParams.set('features', 'details')
  url.searchParams.set('lang', 'en')
  url.searchParams.set('apiKey', key)
  const response = await fetchProvider(url)
  if (!response.ok) return null
  const parsed = guideDetailsSchema.safeParse(await response.json() as unknown)
  if (!parsed.success) return null
  const normalized = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const details = parsed.data.features.find(({ properties }) => {
    if (properties.feature_type !== 'details' || ![properties.name, readableName(properties)].some(candidate => candidate && normalized(candidate) === normalized(name))) return false
    const latDistance = (properties.lat - latitude) * 111_000
    const lonDistance = (properties.lon - longitude) * 111_000 * Math.cos(latitude * Math.PI / 180)
    return Math.hypot(latDistance, lonDistance) < 200
  })?.properties
  if (!details) return null
  const website = details.website && ['https:', 'http:'].includes(new URL(details.website).protocol) ? details.website : null
  return { description: details.description?.trim().slice(0, 1200) || null, website }
}
