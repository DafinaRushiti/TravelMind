import { z } from 'zod'
import { DestinationProviderError, searchDestinations } from './destination-service'
import { fetchProvider } from './provider-request'

const reverseSchema = z.object({ results: z.array(z.object({
  country: z.string().optional(),
  timezone: z.object({ name: z.string().min(1).max(80) }),
})).min(1) })

export type TripPreviewInput = { destination_id: string; destination_name: string; destination_country: string | null; start_date: string; end_date: string }

export function previewDates(start: string, end: string) {
  const first = Date.parse(`${start}T00:00:00Z`)
  const last = Date.parse(`${end}T00:00:00Z`)
  const valid = (value: string, timestamp: number) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
  if (!valid(start, first) || !valid(end, last) || first > last || (last - first) / 86400000 >= 366) return null
  return Array.from({ length: (last - first) / 86400000 + 1 }, (_, index) => ({ day_number: index + 1, date: new Date(first + index * 86400000).toISOString().slice(0, 10) }))
}

export async function previewTrip(input: TripPreviewInput) {
  const days = previewDates(input.start_date, input.end_date)
  if (!days) throw new DestinationProviderError('NOT_FOUND')
  const normalize = (value: string) => value.trim().toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  const { destinations } = await searchDestinations(input.destination_country ? `${input.destination_name}, ${input.destination_country}` : input.destination_name)
  const matches = destinations.filter(place => place.id === input.destination_id && normalize(place.name) === normalize(input.destination_name) && (input.destination_country === null || (place.country && normalize(place.country) === normalize(input.destination_country))))
  if (matches.length !== 1) throw new DestinationProviderError('NOT_FOUND')
  const destination = matches[0]
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new DestinationProviderError('NOT_CONFIGURED')
  const url = new URL('https://api.geoapify.com/v1/geocode/reverse')
  url.searchParams.set('lat', String(destination.latitude))
  url.searchParams.set('lon', String(destination.longitude))
  url.searchParams.set('format', 'json')
  url.searchParams.set('apiKey', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new Error('Reverse geocoding failed')
    const parsed = reverseSchema.parse(await response.json() as unknown)
    const match = parsed.results[0]
    if (destination.country && match.country && normalize(match.country) !== normalize(destination.country)) throw new Error('Provider countries differ')
    new Intl.DateTimeFormat('en-US', { timeZone: match.timezone.name })
    return { destination: { ...destination, timezone: match.timezone.name }, days, saved: false }
  } catch {
    throw new DestinationProviderError('UNAVAILABLE')
  }
}
