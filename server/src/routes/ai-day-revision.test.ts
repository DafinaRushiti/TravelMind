import * as origins from '../services/trip-origin-service'
import express from 'express'
import request from 'supertest'
import * as aiService from '../services/ai-service'
import * as usage from '../services/ai-usage-service'
import * as itineraryService from '../services/itinerary-service'
import * as dayService from '../services/new-trip-day-service'
import * as routing from '../services/routing-service'
import * as revisions from '../services/ai-day-revision-service'
import * as journeys from '../services/journey-service'
import { aiDayRevisionRouter } from './ai-day-revision'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { db: {}, userId: 'user-a' }; next() } }))
const app = express()
app.use(express.json())
app.use('/api/ai/day-revision', aiDayRevisionRouter)
const tripId = '00000000-0000-4000-8000-000000000001'
const dayId = '00000000-0000-4000-8000-000000000002'
const itemA = '00000000-0000-4000-8000-000000000003'
const itemB = '00000000-0000-4000-8000-000000000004'
const day = { id: dayId, date: '2028-02-28', day_number: 1, items: [
  { id: itemA, title: 'Museum', start_time: '09:00:00', duration_minutes: 60, place_latitude: 41.4, place_longitude: 2.17, place_address: 'Barcelona', place_category: 'tourism.sights' },
  { id: itemB, title: 'Cafe', start_time: '11:00:00', duration_minutes: 60, place_latitude: 41.41, place_longitude: 2.18, place_address: 'Barcelona', place_category: 'catering.cafe' },
] }
const itinerary = { trip: { id: tripId, revision: 3, destination_name: 'Barcelona' }, days: [day] }
const body = { trip_id: tripId, day_id: dayId, request: 'Move the cafe to afternoon', constraints: { pace: 'relaxed', foodStop: true, startTime: '08:00', endTime: '20:00', maxWalkingKm: 2, maxLegMeters: 1500 } }
beforeEach(() => { jest.spyOn(origins, 'getTripOrigin').mockResolvedValue(null); jest.spyOn(dayService, 'interpretJourneyTimeBudget').mockResolvedValue(null) })
afterEach(() => jest.restoreAllMocks())

it('adapts only the remaining route and allows a fixed booking to close a removed-stop gap', async () => {
  const fixedId = '00000000-0000-4000-8000-000000000007'
  const fixed = { ...day.items[1], id: fixedId, title: 'Fixed dinner', start_time: '19:00:00', is_fixed: true }
  const owned = { ...itinerary, trip: { ...itinerary.trip, destination_timezone: 'Europe/Rome' }, days: [{ ...day, items: [...day.items, fixed] }] }
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue(owned as never)
  jest.spyOn(journeys, 'readJourney').mockResolvedValue({ journey: { revision: 4, current_item_id: itemB, progress: { [itemA]: 'visited' } }, itineraryChanged: false } as never)
  jest.spyOn(usage, 'reserveAiUsage').mockResolvedValue('reservation')
  jest.spyOn(usage, 'finishAiUsage').mockResolvedValue()
  const generated = [day.items[0], fixed].map(item => ({ placeId: item.id, startTime: item.start_time.slice(0, 5), durationMinutes: item.duration_minutes, place: { id: item.id, name: item.title, address: item.place_address, latitude: item.place_latitude, longitude: item.place_longitude } }))
  const generate = jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue(generated.slice(1))
  const walk = jest.spyOn(routing, 'walkingRoute').mockResolvedValue({ distanceMeters: 1000, durationSeconds: 600, legs: [{ distanceMeters: 1000, durationSeconds: 600 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] } })
  const create = jest.spyOn(revisions, 'createDayRevision').mockResolvedValue({ id: fixedId, trip_id: tripId, day_id: dayId, operations: generated.map(item => ({ itemId: item.placeId, startTime: item.startTime, durationMinutes: item.durationMinutes })), status: 'pending' } as never)
  const response = await request(app).post('/api/ai/day-revision/proposals').send({ ...body, request: "It's closed", journey_only: true, constraints: { ...body.constraints, foodStop: false } })
  expect(response.status).toBe(201)
  expect(response.body.proposal).toMatchObject({ route_scope: 'remaining', removed: ['Cafe'], fixed_changes: [] })
  expect(generate.mock.calls[0][6]?.request).toContain('current stop is Cafe')
  expect(generate.mock.calls[0][3].map(item => item.id)).toEqual([itemB, fixedId])
  expect(walk).toHaveBeenCalledWith([[2.17, 41.4], [2.18, 41.41]])
  expect(create.mock.calls[0][5]).toBe(4)
  jest.mocked(dayService.generateNewTripDay).mockResolvedValue([{ ...generated[1], startTime: '18:00' }])
  expect((await request(app).post('/api/ai/day-revision/proposals').send({ ...body, journey_only: true })).body.error.code).toBe('JOURNEY_LOCKED_STOP')
  jest.mocked(dayService.generateNewTripDay).mockResolvedValue(Object.assign(generated.slice(1), { remainingMinutes: 1 }))
  expect((await request(app).post('/api/ai/day-revision/proposals').send({ ...body, journey_only: true })).body.error.code).toBe('REMAINING_TIME_CONFLICT')
  expect(create).toHaveBeenCalledTimes(1)
})

it('recalculates origin-inclusive walking when recovering a saved-day review', async () => {
  const proposal = { id: tripId, trip_id: tripId, day_id: dayId, base_revision: 3, status: 'pending', expires_at: '2099-01-01T00:00:00Z', operations: [{ itemId: itemA, startTime: '09:00', durationMinutes: 60 }, { itemId: itemB, startTime: '11:00', durationMinutes: 60 }] }
  jest.spyOn(revisions, 'getDayRevision').mockResolvedValue(proposal as never)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue(itinerary as never)
  jest.mocked(origins.getTripOrigin).mockResolvedValue({ name: 'Hotel', latitude: 41.39, longitude: 2.16, return_to_origin: false } as never)
  jest.spyOn(routing, 'walkingRoute').mockResolvedValue({ distanceMeters: 1000, durationSeconds: 600, legs: [{ distanceMeters: 500, durationSeconds: 300 }, { distanceMeters: 500, durationSeconds: 300 }], geometry: { type: 'LineString', coordinates: [[2.16, 41.39], [2.17, 41.4], [2.18, 41.41]] } })
  const response = await request(app).get(`/api/ai/day-revision/proposals/${tripId}`)
  expect(response.status).toBe(200)
  expect(response.body.proposal.schedule_review).toMatchObject({ status: 'feasible', totalWalkingMeters: 1000 })
  expect(response.body.proposal.schedule_review.note).toContain('Leave Hotel by approximately 08:55')
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ ...itinerary, trip: { ...itinerary.trip, revision: 4 } } as never)
  expect((await request(app).get(`/api/ai/day-revision/proposals/${tripId}`)).status).toBe(409)
})

it('prepares an exact reviewed revision from owned mapped stops and real route data', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue(itinerary as never)
  jest.spyOn(usage, 'reserveAiUsage').mockResolvedValue('reservation-1')
  jest.spyOn(usage, 'finishAiUsage').mockResolvedValue()
  jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue([
    { placeId: itemA, startTime: '09:00', durationMinutes: 60, place: { id: itemA, name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17 } },
    { placeId: itemB, startTime: '14:00', durationMinutes: 90, place: { id: itemB, name: 'Cafe', address: 'Barcelona', latitude: 41.41, longitude: 2.18 } },
  ])
  jest.spyOn(routing, 'walkingRoute').mockResolvedValue({ distanceMeters: 1200, durationSeconds: 900, legs: [{ distanceMeters: 1200, durationSeconds: 900 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] } })
  const create = jest.spyOn(revisions, 'createDayRevision').mockResolvedValue({ id: '00000000-0000-4000-8000-000000000005', user_id: '00000000-0000-4000-8000-000000000006', trip_id: tripId, day_id: dayId, base_revision: 3, operations: [{ itemId: itemA, startTime: '09:00', durationMinutes: 60 }, { itemId: itemB, startTime: '14:00', durationMinutes: 90 }], status: 'pending', created_at: '2028-01-01T00:00:00Z', expires_at: '2028-01-01T00:10:00Z', applied_at: null, applied_revision: null })
  const response = await request(app).post('/api/ai/day-revision/proposals').send(body)
  expect(response.status).toBe(201)
  expect(response.body.proposal).toMatchObject({ status: 'pending', changes: [expect.stringContaining('Cafe')], items: [expect.objectContaining({ name: 'Museum' }), expect.objectContaining({ name: 'Cafe', start_time: '14:00' })] })
  expect(create).toHaveBeenCalledWith({}, tripId, dayId, 3, [expect.objectContaining({ itemId: itemA }), expect.objectContaining({ itemId: itemB, startTime: '14:00' })], undefined)
})

it('refuses a route over the requested walking limit before creating a proposal', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue(itinerary as never)
  jest.spyOn(usage, 'reserveAiUsage').mockResolvedValue('reservation-1')
  jest.spyOn(usage, 'finishAiUsage').mockResolvedValue()
  jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue(day.items.map(item => ({ placeId: item.id, startTime: item.id === itemB ? '14:00' : item.start_time.slice(0, 5), durationMinutes: item.duration_minutes, place: { id: item.id, name: item.title, address: item.place_address, latitude: item.place_latitude, longitude: item.place_longitude } })) as never)
  jest.spyOn(routing, 'walkingRoute').mockResolvedValue({ distanceMeters: 3000, durationSeconds: 1800, legs: [{ distanceMeters: 3000, durationSeconds: 1800 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] } })
  const create = jest.spyOn(revisions, 'createDayRevision')
  const response = await request(app).post('/api/ai/day-revision/proposals').send(body)
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe('WALKING_LIMIT_UNVERIFIED')
  expect(create).not.toHaveBeenCalled()
})

it('requires a meaningful change and keeps the existing day untouched', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue(itinerary as never)
  jest.spyOn(usage, 'reserveAiUsage').mockResolvedValue('reservation-1')
  jest.spyOn(usage, 'finishAiUsage').mockResolvedValue()
  jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue(day.items.map(item => ({ placeId: item.id, startTime: item.start_time.slice(0, 5), durationMinutes: item.duration_minutes, place: { id: item.id, name: item.title, address: item.place_address, latitude: item.place_latitude, longitude: item.place_longitude } })) as never)
  const create = jest.spyOn(revisions, 'createDayRevision')
  const response = await request(app).post('/api/ai/day-revision/proposals').send(body)
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe('NO_CHANGE_PROPOSED')
  expect(create).not.toHaveBeenCalled()
})
