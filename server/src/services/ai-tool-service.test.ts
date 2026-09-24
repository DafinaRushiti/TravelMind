import type { AuthContext } from '../middleware/auth'
import * as placeService from './place-service'
import * as previewService from './trip-preview-service'
import * as routingService from './routing-service'
import * as itineraryService from './itinerary-service'
import * as favoriteService from './favorite-service'
import * as destinationService from './destination-service'
import * as proposalService from './ai-proposal-service'
import { AiToolError, aiToolDefinitions, executeAiTool } from './ai-tool-service'

const auth = { userId: 'user-a', db: {} } as AuthContext
const destination = { id: 'city-1', name: 'Barcelona', country: 'Spain', timezone: 'Europe/Madrid', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' as const }
const base = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01' }

afterEach(() => jest.restoreAllMocks())

it('publishes a bounded allowlist with confirmation for the change tool', () => {
  expect(aiToolDefinitions.map(tool => tool.function.name)).toEqual(['discover_destination_places', 'calculate_walking_route', 'propose_saved_place_addition'])
  expect(aiToolDefinitions.every(tool => tool.function.parameters.additionalProperties === false)).toBe(true)
})

const change = { name: 'propose_saved_place_addition', arguments: {
  trip_id: '11111111-1111-4111-8111-111111111111', day_id: '22222222-2222-4222-8222-222222222222',
  favorite_id: '33333333-3333-4333-8333-333333333333', expected_revision: 2,
  start_time: '10:30', duration_minutes: 60,
} }

it('creates only an owned, in-city proposal; applying it remains a separate confirmation', async () => {
  const trip = { id: change.arguments.trip_id, destination_name: 'Barcelona', destination_country: 'Spain', revision: 2 }
  const day = { id: change.arguments.day_id, date: '2028-02-28', items: [] }
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ trip, days: [day] } as never)
  jest.spyOn(favoriteService, 'getFavorite').mockResolvedValue({ id: change.arguments.favorite_id, name: 'Museum', address: null, latitude: 41.4, longitude: 2.17 } as never)
  jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
  const create = jest.spyOn(proposalService, 'createAiProposal').mockResolvedValue({ id: 'proposal-1', status: 'pending' } as never)
  const apply = jest.spyOn(proposalService, 'applyAiProposal')
  await expect(executeAiTool(auth, change)).resolves.toMatchObject({ proposal: { status: 'pending' }, preview: { place: { name: 'Museum' } } })
  expect(create).toHaveBeenCalledWith(auth.db, change.arguments.trip_id, 2, [{ dayId: change.arguments.day_id, favoriteId: change.arguments.favorite_id, startTime: '10:30', durationMinutes: 60 }])
  expect(apply).not.toHaveBeenCalled()
})

it('rejects stale and foreign-day tool requests before creating a proposal', async () => {
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ trip: { revision: 3 }, days: [] } as never)
  const create = jest.spyOn(proposalService, 'createAiProposal')
  await expect(executeAiTool(auth, change)).rejects.toMatchObject({ code: 'STALE' })
  await expect(executeAiTool(auth, { ...change, arguments: { ...change.arguments, expected_revision: 3 } })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  expect(create).not.toHaveBeenCalled()
})

it('rejects an out-of-city saved place and extra model arguments', async () => {
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({
    trip: { destination_name: 'Barcelona', destination_country: 'Spain', revision: 2 },
    days: [{ id: change.arguments.day_id, date: '2028-02-28', items: [] }],
  } as never)
  jest.spyOn(favoriteService, 'getFavorite').mockResolvedValue({ id: change.arguments.favorite_id, name: 'Paris place', latitude: 48.86, longitude: 2.35 } as never)
  jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
  const create = jest.spyOn(proposalService, 'createAiProposal')
  await expect(executeAiTool(auth, change)).rejects.toMatchObject({ code: 'PLACE_OUTSIDE_DESTINATION' })
  await expect(executeAiTool(auth, { ...change, arguments: { ...change.arguments, user_id: 'someone-else' } })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' })
  expect(create).not.toHaveBeenCalled()
})

it('validates arguments and reuses destination and place services for discovery', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination, days: [], saved: false })
  const search = jest.spyOn(placeService, 'searchPlaces').mockResolvedValue({ places: [] })
  await expect(executeAiTool(auth, { name: 'discover_destination_places', arguments: { ...base, category: 'sights' } })).resolves.toMatchObject({ tool: 'discover_destination_places', places: [] })
  expect(search).toHaveBeenCalledWith(2.17, 41.39, 'sights')
  await expect(executeAiTool(auth, { name: 'discover_destination_places', arguments: { ...base, category: 'hotels' } })).rejects.toBeInstanceOf(AiToolError)
})

it('re-verifies every route place and delegates distance to Mapbox', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination, days: [], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails')
    .mockResolvedValueOnce({ external_place_id: 'geo-1', name: 'Museum', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: null })
    .mockResolvedValueOnce({ external_place_id: 'geo-2', name: 'Park', latitude: 41.41, longitude: 2.18, category: 'leisure.park', address: null })
  const route = jest.spyOn(routingService, 'walkingRoute').mockResolvedValue({ distanceMeters: 1200, durationSeconds: 900, geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] }, legs: [{ distanceMeters: 1200, durationSeconds: 900 }] })
  await expect(executeAiTool(auth, { name: 'calculate_walking_route', arguments: { ...base, place_ids: ['geo-1', 'geo-2'] } })).resolves.toMatchObject({ tool: 'calculate_walking_route', route: { distanceMeters: 1200 } })
  expect(route).toHaveBeenCalledWith([[2.17, 41.4], [2.18, 41.41]])
})

it('requires authenticated context and rejects duplicate IDs before providers', async () => {
  await expect(executeAiTool({ userId: '', db: {} } as AuthContext, { name: 'discover_destination_places', arguments: { ...base, category: 'sights' } })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  const preview = jest.spyOn(previewService, 'previewTrip')
  await expect(executeAiTool(auth, { name: 'calculate_walking_route', arguments: { ...base, place_ids: ['geo-1', 'geo-1'] } })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' })
  expect(preview).not.toHaveBeenCalled()
})
