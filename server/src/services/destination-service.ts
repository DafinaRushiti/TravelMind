import { z } from 'zod'
import { fetchProvider } from './provider-request'

const responseSchema = z.object({ features: z.array(z.object({
  properties: z.object({
    mapbox_id: z.string().min(1).max(512), name: z.string().min(1).max(200),
    feature_type: z.enum(['place', 'locality']),
    coordinates: z.object({ longitude: z.number().finite().min(-180).max(180), latitude: z.number().finite().min(-90).max(90) }),
    context: z.object({ country: z.object({ name: z.string().max(120) }).optional() }).optional(),
  }),
})).max(5) })

export class DestinationProviderError extends Error {
  constructor(public readonly code: 'UNAVAILABLE' | 'NOT_CONFIGURED') { super(code) }
}

export async function searchDestinations(query: string) {
  const key = process.env.MAPBOX_ACCESS_TOKEN
  if (!key) throw new DestinationProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.mapbox.com/search/geocode/v6/forward')
  url.searchParams.set('q', query)
  url.searchParams.set('types', 'place')
  url.searchParams.set('autocomplete', 'false')
  url.searchParams.set('limit', '5')
  url.searchParams.set('access_token', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new DestinationProviderError('UNAVAILABLE')
    const parsed = responseSchema.safeParse(await response.json() as unknown)
    if (!parsed.success) throw new DestinationProviderError('UNAVAILABLE')
    return { destinations: parsed.data.features.map(({ properties }) => ({
      id: properties.mapbox_id, name: properties.name,
      country: properties.context?.country?.name ?? null,
      longitude: properties.coordinates.longitude, latitude: properties.coordinates.latitude,
      provider: 'Mapbox' as const,
    })) }
  } catch {
    throw new DestinationProviderError('UNAVAILABLE')
  }
}
