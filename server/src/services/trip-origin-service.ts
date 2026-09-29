import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { resolveDestinationCenter, type DestinationCenter } from './destination-service'
import { getItinerary } from './itinerary-service'
import { fetchProvider } from './provider-request'
import { nearDestination } from './new-trip-day-service'
import { getTrip, checkError } from './trip-service'

const candidateSchema = z.object({ place_id: z.string().min(1).max(512), formatted: z.string().min(1).max(300), name: z.string().max(160).optional(), lat: z.number().finite().min(-90).max(90), lon: z.number().finite().min(-180).max(180) })
const searchSchema = z.object({ results: z.array(candidateSchema).max(5) })
export const originSelectionSchema = z.object({ query: z.string().trim().min(3).max(160), place_id: z.string().min(1).max(512), return_to_origin: z.boolean().default(false), kind: z.enum(['stay', 'start']) }).strict()
export const verifiedOriginSchema = z.object({ query: z.string(), name: z.string().min(1).max(160), address: z.string().min(1).max(300), external_place_id: z.string().min(1).max(512), latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180), return_to_origin: z.boolean().default(false), kind: z.enum(['stay', 'start']), provider: z.literal('geoapify') }).strict()
export const originSchema = z.object({ trip_id: z.string().uuid(), name: z.string(), address: z.string(), external_place_id: z.string(), latitude: z.number(), longitude: z.number(), return_to_origin: z.boolean().default(false), kind: z.enum(['stay', 'start']), provider: z.literal('geoapify'), updated_at: z.string() })
export class OriginError extends Error { constructor(public readonly code: 'UNAVAILABLE' | 'NOT_FOUND' | 'NOT_CONFIGURED') { super(code) } }

export async function searchTripOrigins(db: SupabaseClient, userId: string, tripId: string, query: string) {
  const itinerary = await getItinerary(db, userId, tripId)
  const stop = itinerary.days.flatMap(day => day.items).find(item => item.place_provider === 'geoapify' && item.place_longitude !== null && item.place_latitude !== null)
  const knownLocation = stop ? { longitude: stop.place_longitude!, latitude: stop.place_latitude! } : undefined
  return searchDestinationOrigins(itinerary.trip.destination_name, itinerary.trip.destination_country, query, knownLocation)
}

export async function searchDestinationOrigins(destinationName: string, destinationCountry: string | null, query: string, knownLocation?: DestinationCenter) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new OriginError('NOT_CONFIGURED')
  const center = await resolveDestinationCenter(destinationName, destinationCountry, knownLocation)
  const url = new URL('https://api.geoapify.com/v1/geocode/search')
  url.searchParams.set('text', `${query}, ${destinationName}${destinationCountry ? `, ${destinationCountry}` : ''}`)
  url.searchParams.set('format', 'json')
  url.searchParams.set('limit', '5')
  url.searchParams.set('filter', `circle:${center.longitude},${center.latitude},25000`)
  url.searchParams.set('bias', `proximity:${center.longitude},${center.latitude}`)
  url.searchParams.set('apiKey', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new Error('Geocoding failed')
    const parsed = searchSchema.parse(await response.json() as unknown)
    return parsed.results.filter(value => nearDestination({ latitude: value.lat, longitude: value.lon }, center)).map(value => ({ id: value.place_id, name: value.name || value.formatted, address: value.formatted, latitude: value.lat, longitude: value.lon, attribution: '© OpenStreetMap contributors · Geoapify' }))
  } catch { throw new OriginError('UNAVAILABLE') }
}

export async function verifyNewTripOrigin(destination: { name: string; country: string | null }, input?: z.infer<typeof originSelectionSchema> | null) {
  if (!input) return null
  const matches = await searchDestinationOrigins(destination.name, destination.country, input.query)
  const choice = matches.find(candidate => candidate.id === input.place_id)
  if (!choice) throw new OriginError('NOT_FOUND')
  return verifiedOriginSchema.parse({ query: input.query, name: choice.name.slice(0, 160), address: choice.address, external_place_id: choice.id, latitude: choice.latitude, longitude: choice.longitude, return_to_origin: input.return_to_origin, kind: input.kind, provider: 'geoapify' })
}

export async function getTripOrigin(db: SupabaseClient, userId: string, tripId: string) {
  await getTrip(db, userId, tripId)
  const { data, error } = await db.from('trip_origins').select('*').eq('trip_id', tripId).maybeSingle()
  if (error?.code === '42P01' || error?.code === 'PGRST205') return null
  checkError(error)
  return data ? originSchema.parse(data) : null
}

export async function setTripOrigin(db: SupabaseClient, userId: string, tripId: string, revision: number, query: string, placeId: string, kind: 'stay' | 'start', returnToOrigin = false) {
  const candidates = await searchTripOrigins(db, userId, tripId, query)
  const candidate = candidates.find(value => value.id === placeId)
  if (!candidate) throw new OriginError('NOT_FOUND')
  const { data, error } = await db.rpc('set_trip_origin_with_return', {
    p_trip_id: tripId, p_expected_revision: revision, p_name: candidate.name.slice(0, 160), p_address: candidate.address,
    p_external_place_id: candidate.id, p_latitude: candidate.latitude, p_longitude: candidate.longitude, p_kind: kind, p_return_to_origin: returnToOrigin,
  })
  checkError(error)
  return originSchema.parse(data)
}

export async function clearTripOrigin(db: SupabaseClient, userId: string, tripId: string, revision: number) {
  await getTrip(db, userId, tripId)
  const { data, error } = await db.rpc('clear_trip_origin', { p_trip_id: tripId, p_expected_revision: revision })
  checkError(error)
  return data === true
}
