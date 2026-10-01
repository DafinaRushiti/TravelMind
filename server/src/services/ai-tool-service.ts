import { z } from 'zod'
import type { AuthContext } from '../middleware/auth'
import { getPlaceDetails, placeCategories, searchPlaces } from './place-service'
import { nearDestination } from './new-trip-day-service'
import { previewTrip } from './trip-preview-service'
import { walkingRoute } from './routing-service'
import { getItinerary } from './itinerary-service'
import { getFavorite } from './favorite-service'
import { resolveDestinationCenter } from './destination-service'
import { createAiProposal } from './ai-proposal-service'

const destinationFields = {
  destination_id: z.string().min(1).max(512),
  destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(),
  start_date: z.string(), end_date: z.string(),
}
const discoverSchema = z.object({
  name: z.literal('discover_destination_places'),
  arguments: z.object({ ...destinationFields, category: z.enum(['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches']), offset: z.number().int().nonnegative().safe().optional() }).strict(),
}).strict()
const routeSchema = z.object({
  name: z.literal('calculate_walking_route'),
  arguments: z.object({ ...destinationFields, place_ids: z.array(z.string().min(1).max(512)).min(2) }).strict()
    .refine(value => new Set(value.place_ids).size === value.place_ids.length, 'Place IDs must be distinct.'),
}).strict()
const proposeAdditionSchema = z.object({
  name: z.literal('propose_saved_place_addition'),
  arguments: z.object({
    trip_id: z.string().uuid(), day_id: z.string().uuid(), favorite_id: z.string().uuid(),
    expected_revision: z.number().int().nonnegative(),
    start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    duration_minutes: z.number().int().min(15).max(240),
  }).strict(),
}).strict()
export const aiToolRequestSchema = z.discriminatedUnion('name', [discoverSchema, routeSchema, proposeAdditionSchema])
export type AiToolRequest = z.infer<typeof aiToolRequestSchema>

export const aiToolDefinitions = [
  {
    type: 'function' as const,
    function: {
      name: 'discover_destination_places',
      description: 'Find bounded, verified Geoapify places near a user-confirmed Mapbox destination. Read only.',
      parameters: { type: 'object', additionalProperties: false, required: ['destination_id', 'destination_name', 'destination_country', 'start_date', 'end_date', 'category'], properties: {
        destination_id: { type: 'string' }, destination_name: { type: 'string' }, destination_country: { type: ['string', 'null'] },
        start_date: { type: 'string' }, end_date: { type: 'string' }, category: { type: 'string', enum: Object.keys(placeCategories) },
      } },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'calculate_walking_route',
      description: 'Calculate a real Mapbox walking route through two or more verified Geoapify place IDs near a confirmed destination. Read only.',
      parameters: { type: 'object', additionalProperties: false, required: ['destination_id', 'destination_name', 'destination_country', 'start_date', 'end_date', 'place_ids'], properties: {
        destination_id: { type: 'string' }, destination_name: { type: 'string' }, destination_country: { type: ['string', 'null'] },
        start_date: { type: 'string' }, end_date: { type: 'string' }, place_ids: { type: 'array', minItems: 2, items: { type: 'string' } },
      } },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'propose_saved_place_addition',
      description: 'Prepare an expiring preview to add one owned saved place to one owned trip day. Does not change the itinerary until the user confirms it.',
      parameters: { type: 'object', additionalProperties: false, required: ['trip_id', 'day_id', 'favorite_id', 'expected_revision', 'start_time', 'duration_minutes'], properties: {
        trip_id: { type: 'string' }, day_id: { type: 'string' }, favorite_id: { type: 'string' }, expected_revision: { type: 'integer', minimum: 0 },
        start_time: { type: 'string' }, duration_minutes: { type: 'integer', minimum: 15, maximum: 240 },
      } },
    },
  },
] as const

export class AiToolError extends Error {
  constructor(public readonly code: 'INVALID_ARGUMENTS' | 'UNAUTHORIZED' | 'PLACE_OUTSIDE_DESTINATION' | 'STALE' | 'NOT_FOUND') { super(code) }
}

export async function executeAiTool(auth: AuthContext, raw: unknown) {
  if (!auth.userId || !auth.db) throw new AiToolError('UNAUTHORIZED')
  const parsed = aiToolRequestSchema.safeParse(raw)
  if (!parsed.success) throw new AiToolError('INVALID_ARGUMENTS')
  if (parsed.data.name === 'propose_saved_place_addition') {
    const args = parsed.data.arguments
    const itinerary = await getItinerary(auth.db, auth.userId, args.trip_id)
    if (itinerary.trip.revision !== args.expected_revision) throw new AiToolError('STALE')
    const day = itinerary.days.find(value => value.id === args.day_id)
    if (!day) throw new AiToolError('NOT_FOUND')
    const favorite = await getFavorite(auth.db, auth.userId, args.favorite_id)
    const center = await resolveDestinationCenter(itinerary.trip.destination_name, itinerary.trip.destination_country)
    if (!nearDestination(favorite, center)) throw new AiToolError('PLACE_OUTSIDE_DESTINATION')
    if (day.items.some(item => item.place_provider === 'geoapify' && item.external_place_id === favorite.external_place_id)) throw new AiToolError('INVALID_ARGUMENTS')
    const proposedStart = Number(args.start_time.slice(0, 2)) * 60 + Number(args.start_time.slice(3))
    const proposedEnd = proposedStart + args.duration_minutes
    if (proposedEnd > 1440 || day.items.some(item => {
      if (!item.start_time || !item.duration_minutes) return false
      const start = Number(item.start_time.slice(0, 2)) * 60 + Number(item.start_time.slice(3, 5))
      return proposedStart < start + item.duration_minutes && start < proposedEnd
    })) throw new AiToolError('INVALID_ARGUMENTS')
    const proposal = await createAiProposal(auth.db, args.trip_id, args.expected_revision, [{ dayId: args.day_id, favoriteId: args.favorite_id, startTime: args.start_time, durationMinutes: args.duration_minutes }])
    return { tool: parsed.data.name, proposal, preview: { day_id: day.id, date: day.date, place: { id: favorite.id, name: favorite.name, address: favorite.address, latitude: favorite.latitude, longitude: favorite.longitude }, start_time: args.start_time, duration_minutes: args.duration_minutes } }
  }
  const verified = await previewTrip(parsed.data.arguments)
  if (parsed.data.name === 'discover_destination_places') {
    const result = parsed.data.arguments.offset === undefined
      ? await searchPlaces(verified.destination.longitude, verified.destination.latitude, parsed.data.arguments.category)
      : await searchPlaces(verified.destination.longitude, verified.destination.latitude, parsed.data.arguments.category, parsed.data.arguments.offset)
    return { tool: parsed.data.name, destination: verified.destination, places: result.places }
  }
  const details = await Promise.all(parsed.data.arguments.place_ids.map(getPlaceDetails))
  const places = details.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, category: place.category, latitude: place.latitude, longitude: place.longitude }))
  if (places.some(place => !nearDestination(place, verified.destination))) throw new AiToolError('PLACE_OUTSIDE_DESTINATION')
  return { tool: parsed.data.name, destination: verified.destination, places, route: await walkingRoute(places.map(place => [place.longitude, place.latitude])) }
}
