import { z } from 'zod'
import { fetchProvider } from './provider-request'

export const propertiesSchema = z.object({
  place_id: z.string().min(1).max(512), name: z.string().min(1).max(200).optional(), lat: z.number().finite().min(-90).max(90), lon: z.number().finite().min(-180).max(180),
  categories: z.array(z.string().max(120)).max(30).default([]), formatted: z.string().max(300).optional(),
})
const responseSchema = z.object({ features: z.array(z.object({ properties: propertiesSchema })).max(20) })

export const placeCategories = {
  sights: 'tourism.sights', restaurants: 'catering.restaurant',
  cafes: 'catering.cafe', parks: 'leisure.park', shopping: 'commercial.shopping_mall',
} as const
export type PlaceCategory = keyof typeof placeCategories

export class PlaceProviderError extends Error {
  constructor(public readonly code: 'UNAVAILABLE' | 'NOT_CONFIGURED' | 'NOT_FOUND') { super(code) }
}

export async function searchPlaces(lon: number, lat: number, category: PlaceCategory) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.geoapify.com/v2/places')
  url.searchParams.set('categories', placeCategories[category])
  url.searchParams.set('filter', `circle:${lon},${lat},2000`)
  url.searchParams.set('bias', `proximity:${lon},${lat}`)
  url.searchParams.set('limit', '20')
  url.searchParams.set('apiKey', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new PlaceProviderError('UNAVAILABLE')
    const parsed = responseSchema.safeParse(await response.json() as unknown)
    if (!parsed.success) throw new PlaceProviderError('UNAVAILABLE')
    return { places: parsed.data.features.flatMap(({ properties }) => properties.name ? [{
      id: properties.place_id, name: properties.name, latitude: properties.lat, longitude: properties.lon,
      category: properties.categories[0] ?? placeCategories[category], address: properties.formatted ?? null,
      provider: 'Geoapify' as const, attribution: '© OpenStreetMap contributors · Geoapify',
    }] : []) }
  } catch {
    throw new PlaceProviderError('UNAVAILABLE')
  }
}

export async function getPlaceDetails(placeId: string) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.geoapify.com/v2/place-details')
  url.searchParams.set('id', placeId)
  url.searchParams.set('features', 'details')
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
  if (!details?.name) throw new PlaceProviderError('NOT_FOUND')
  return {
    external_place_id: placeId, name: details.name, latitude: details.lat, longitude: details.lon,
    category: details.categories[0] ?? null, address: details.formatted ?? null,
  }
}
