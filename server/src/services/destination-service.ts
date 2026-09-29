import { z } from 'zod'
import { fetchProvider } from './provider-request'

const responseSchema = z.object({ features: z.array(z.object({
  properties: z.object({
    mapbox_id: z.string().min(1).max(512), name: z.string().min(1).max(200),
    feature_type: z.enum(['place', 'locality', 'region']),
    coordinates: z.object({ longitude: z.number().finite().min(-180).max(180), latitude: z.number().finite().min(-90).max(90) }),
    context: z.object({ country: z.object({ name: z.string().max(120) }).optional() }).optional(),
  }),
})).max(5) })

export class DestinationProviderError extends Error {
  constructor(public readonly code: 'UNAVAILABLE' | 'NOT_CONFIGURED' | 'NOT_FOUND') { super(code) }
}

export type DestinationCenter = { latitude: number; longitude: number }

export async function resolveDestinationCenter(name: string, country: string | null, knownLocation?: DestinationCenter): Promise<DestinationCenter> {
  const { destinations } = await searchDestinations(country ? `${name}, ${country}` : name)
  const normalize = (value: string) => value.trim().toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  const matches = destinations.filter(value => normalize(value.name) === normalize(name) && (!country || (value.country && normalize(value.country) === normalize(country))))
  // A saved, provider-backed stop disambiguates duplicate city names without guessing.
  const located = knownLocation && matches.length > 1 ? matches.filter(value => {
    const bounds = destinationBounds(knownLocation)
    return value.latitude >= bounds.south && value.latitude <= bounds.north && value.longitude >= bounds.west && value.longitude <= bounds.east
  }) : matches
  if (located.length !== 1) throw new DestinationProviderError('NOT_FOUND')
  return { latitude: located[0].latitude, longitude: located[0].longitude }
}

// A conservative city-area filter until trips store a verified geographic boundary.
export function destinationBounds(center: DestinationCenter) {
  const latitudeDelta = 25 / 111.32
  const longitudeDelta = 25 / (111.32 * Math.max(0.01, Math.cos(center.latitude * Math.PI / 180)))
  return { south: Math.max(-90, center.latitude - latitudeDelta), north: Math.min(90, center.latitude + latitudeDelta), west: center.longitude - longitudeDelta, east: center.longitude + longitudeDelta }
}

const normalizeCountry = (value: string) => value.trim().toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
// Use runtime country names rather than a growing list of destination-specific aliases.
const countryCodes = new Map<string, string>()
for (const language of ['en', 'sq', 'de']) {
  const names = new Intl.DisplayNames([language], { type: 'region' })
  for (let first = 65; first <= 90; first++) for (let second = 65; second <= 90; second++) {
    const code = String.fromCharCode(first, second)
    const name = names.of(code)
    if (name && name !== code) countryCodes.set(normalizeCountry(name), (new Intl.Locale(`und-${code}`).region ?? code).toLowerCase())
  }
}

export async function searchDestinations(query: string) {
  const key = process.env.MAPBOX_ACCESS_TOKEN
  if (!key) throw new DestinationProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.mapbox.com/search/geocode/v6/forward')
  url.searchParams.set('q', query)
  url.searchParams.set('types', 'place,locality')
  url.searchParams.set('language', 'en')
  const country = query.includes(',') ? countryCodes.get(normalizeCountry(query.split(',').at(-1)!)) : undefined
  if (country) url.searchParams.set('country', country)
  url.searchParams.set('autocomplete', 'false')
  url.searchParams.set('limit', '5')
  url.searchParams.set('access_token', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new DestinationProviderError('UNAVAILABLE')
    const parsed = responseSchema.safeParse(await response.json() as unknown)
    if (!parsed.success) throw new DestinationProviderError('UNAVAILABLE')
    const requestedName = normalizeCountry(query.split(',')[0])
    // Some named destinations are administrative areas rather than city features.
    // Only an exact provider-named region may supplement the normal city results.
    if (!parsed.data.features.some(value => normalizeCountry(value.properties.name) === requestedName)) {
      try {
        const regionUrl = new URL(url)
        regionUrl.searchParams.set('types', 'region')
        const regions = await fetchProvider(regionUrl)
        if (regions.ok) {
          const verified = responseSchema.safeParse(await regions.json() as unknown)
          if (verified.success) parsed.data.features = [...verified.data.features.filter(value => value.properties.feature_type === 'region' && normalizeCountry(value.properties.name) === requestedName), ...parsed.data.features].slice(0, 5)
        }
      } catch { /* Keep the original verified city choices when fallback is unavailable. */ }
    }
    return { destinations: parsed.data.features.filter(({ properties }) => !country || (properties.context?.country?.name && countryCodes.get(normalizeCountry(properties.context.country.name)) === country)).map(({ properties }) => ({
      id: properties.mapbox_id, name: properties.name,
      country: properties.context?.country?.name ?? null,
      longitude: properties.coordinates.longitude, latitude: properties.coordinates.latitude,
      provider: 'Mapbox' as const,
    })) }
  } catch {
    throw new DestinationProviderError('UNAVAILABLE')
  }
}
