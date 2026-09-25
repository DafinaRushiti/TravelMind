import express from 'express'
import request from 'supertest'
import * as aiService from '../services/ai-service'
import * as usageService from '../services/ai-usage-service'
import * as previewService from '../services/trip-preview-service'
import * as placeService from '../services/place-service'
import * as dayService from '../services/new-trip-day-service'
import * as routingService from '../services/routing-service'
import * as toolService from '../services/ai-tool-service'
import * as proposalService from '../services/new-trip-proposal-service'
import * as automaticService from '../services/automatic-trip-planning-service'
import { aiNewTripRouter } from './ai-new-trip'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { db: {}, userId: 'user-a' }; next() } }))
const app = express()
app.use(express.json())
app.use('/api/ai/new-trip', aiNewTripRouter)
const body = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', place_ids: ['geo-1'], preferences: '' }

afterEach(() => jest.restoreAllMocks())

it('returns only an unsaved automatic place selection after authenticated usage checks', async () => {
  jest.spyOn(usageService, 'reserveAiUsage').mockResolvedValue('00000000-0000-4000-8000-000000000001')
  jest.spyOn(usageService, 'finishAiUsage').mockResolvedValue()
  const select = jest.spyOn(automaticService, 'selectAutomaticTripPlaces').mockResolvedValue({ days: [{ date: '2028-02-28', place_ids: ['geo-1'] }], places: [{ id: 'geo-1', name: 'Mall', latitude: 41.4, longitude: 2.17, category: 'commercial.shopping_mall', address: 'Barcelona', provider: 'Geoapify', attribution: 'Geoapify' }] })
  const input = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', interests: ['malls'], pace: 'relaxed' }
  const response = await request(app).post('/api/ai/new-trip/select-places').send(input)
  expect(response.status).toBe(200)
  expect(response.body.days).toEqual([{ date: '2028-02-28', place_ids: ['geo-1'] }])
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-a' }), input, expect.any(AbortSignal))
  expect((await request(app).post('/api/ai/new-trip/select-places').send({ ...input, user_id: 'other-user' })).status).toBe(400)
})

it('builds an unsaved preview only from re-verified destination places', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockResolvedValue({ external_place_id: 'geo-1', name: 'Museum', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona' })
  jest.spyOn(usageService, 'reserveAiUsage').mockResolvedValue('00000000-0000-4000-8000-000000000001')
  jest.spyOn(usageService, 'finishAiUsage').mockResolvedValue()
  const generate = jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue([{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60, place: { id: 'geo-1', name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17 } }])
  const route = jest.spyOn(routingService, 'walkingRoute')
  const response = await request(app).post('/api/ai/new-trip/day-preview').send(body)
  expect(response.status).toBe(200)
  expect(response.body.preview).toMatchObject({ saved: false, items: [{ place_id: 'geo-1', duration_is_suggestion: true }], route: null })
  expect(generate).toHaveBeenCalledWith('2028-02-28', 'Barcelona', '', [expect.objectContaining({ id: 'geo-1' })], expect.any(AbortSignal), undefined, undefined, [])
  expect(route).not.toHaveBeenCalled()
})

it('revises a verified preview without saving and explains the result', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockResolvedValue({ external_place_id: 'geo-1', name: 'Museum', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona' })
  jest.spyOn(usageService, 'reserveAiUsage').mockResolvedValue('00000000-0000-4000-8000-000000000001')
  jest.spyOn(usageService, 'finishAiUsage').mockResolvedValue()
  const generate = jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue([{ placeId: 'geo-1', startTime: '14:00', durationMinutes: 90, place: { id: 'geo-1', name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17 } }])
  const response = await request(app).post('/api/ai/new-trip/revise-day-preview').send({ ...body, request: 'Move the museum to afternoon', items: [{ place_id: 'geo-1', start_time: '09:00', duration_minutes: 60 }] })
  expect(response.status).toBe(200)
  expect(response.body).toMatchObject({ preview: { saved: false, items: [{ place_id: 'geo-1', start_time: '14:00' }] }, changes: [expect.stringContaining('14:00')] })
  expect(generate).toHaveBeenCalledWith('2028-02-28', 'Barcelona', '', [expect.objectContaining({ id: 'geo-1' })], expect.any(AbortSignal), undefined, expect.objectContaining({ request: 'Move the museum to afternoon' }), [])
  expect((await request(app).post('/api/ai/new-trip/revise-day-preview').send({ ...body, request: 'Move it', items: [{ place_id: 'forged', start_time: '09:00', duration_minutes: 60 }] })).status).toBe(400)
})

it('rejects an over-limit verified walking route', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockImplementation(async id => ({ external_place_id: id, name: id, latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona' }))
  jest.spyOn(usageService, 'reserveAiUsage').mockResolvedValue('00000000-0000-4000-8000-000000000001')
  jest.spyOn(usageService, 'finishAiUsage').mockResolvedValue()
  jest.spyOn(dayService, 'generateNewTripDay').mockResolvedValue([{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60, place: { id: 'geo-1', name: 'geo-1', address: 'Barcelona', latitude: 41.4, longitude: 2.17 } }, { placeId: 'geo-2', startTime: '11:00', durationMinutes: 60, place: { id: 'geo-2', name: 'geo-2', address: 'Barcelona', latitude: 41.4, longitude: 2.17 } }])
  jest.spyOn(toolService, 'executeAiTool').mockResolvedValue({ tool: 'calculate_walking_route', route: { distanceMeters: 2500, durationSeconds: 1800, legs: [{ distanceMeters: 2500, durationSeconds: 1800 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.4]] } } } as never)
  const response = await request(app).post('/api/ai/new-trip/day-preview').send({ ...body, place_ids: ['geo-1', 'geo-2'], constraints: { pace: 'balanced', maxWalkingKm: 1, maxLegMeters: null, foodStop: false, startTime: '08:00', endTime: '20:00' } })
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe('WALKING_LIMIT_UNVERIFIED')
})

it('rejects duplicate place IDs before provider or model work', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  const preview = jest.spyOn(previewService, 'previewTrip')
  const response = await request(app).post('/api/ai/new-trip/day-preview').send({ ...body, place_ids: ['geo-1', 'geo-1'] })
  expect(response.status).toBe(400)
  expect(preview).not.toHaveBeenCalled()
})

it('rejects a final review whose Mapbox walking leg does not fit between stops', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockImplementation(async id => ({ external_place_id: id, name: id === 'geo-1' ? 'Museum' : 'Cafe', latitude: 41.4, longitude: id === 'geo-1' ? 2.17 : 2.18, category: 'tourism', address: 'Barcelona' }))
  jest.spyOn(routingService, 'walkingRoute').mockResolvedValue({ distanceMeters: 2000, durationSeconds: 1800, legs: [{ distanceMeters: 2000, durationSeconds: 1800 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.4]] } })
  const create = jest.spyOn(proposalService, 'createNewTripProposal')
  const response = await request(app).post('/api/ai/new-trip/proposals').send({ title: 'Barcelona', destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', items: [{ place_id: 'geo-1', start_time: '09:00', duration_minutes: 60 }, { place_id: 'geo-2', start_time: '10:10', duration_minutes: 60 }] })
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe('SCHEDULE_TRAVEL_CONFLICT')
  expect(create).not.toHaveBeenCalled()
})

it('re-verifies every place and prepares one exact multi-day proposal', async () => {
  const days = [{ date: '2028-02-28', items: [{ place_id: 'geo-1', start_time: '09:00', duration_minutes: 60 }] },
    { date: '2028-02-29', items: [{ place_id: 'geo-2', start_time: '11:00', duration_minutes: 90 }] }]
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: days.map((day, index) => ({ date: day.date, day_number: index + 1 })), saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockImplementation(async id => ({ external_place_id: id, name: id === 'geo-1' ? 'Museum' : 'Park', latitude: 41.4, longitude: 2.17, category: 'tourism', address: 'Barcelona' }))
  const create = jest.spyOn(proposalService, 'createMultiDayTripProposal').mockResolvedValue({ id: 'proposal-1', status: 'pending' } as never)
  const payload = { title: 'Barcelona', destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', days }
  const response = await request(app).post('/api/ai/new-trip/multi-day-proposals').send(payload)
  expect(response.status).toBe(201)
  expect(create).toHaveBeenCalledWith({}, expect.objectContaining({ operations: [expect.objectContaining({ dayDate: '2028-02-28', placeId: 'geo-1', name: 'Museum' }), expect.objectContaining({ dayDate: '2028-02-29', placeId: 'geo-2', name: 'Park' })] }))
  expect((await request(app).post('/api/ai/new-trip/multi-day-proposals').send({ ...payload, days: [days[0], { ...days[1], items: days[0].items }] })).status).toBe(400)
  expect(create).toHaveBeenCalledTimes(1)
})

it('rechecks a selected walking limit after itinerary edits at final review', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockImplementation(async id => ({ external_place_id: id, name: id, latitude: 41.4, longitude: id === 'geo-1' ? 2.17 : 2.18, category: 'tourism', address: 'Barcelona' }))
  jest.spyOn(routingService, 'walkingRoute').mockResolvedValue({ distanceMeters: 2000, durationSeconds: 900, legs: [{ distanceMeters: 2000, durationSeconds: 900 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.4]] } })
  const create = jest.spyOn(proposalService, 'createMultiDayTripProposal')
  const response = await request(app).post('/api/ai/new-trip/multi-day-proposals').send({ title: 'Barcelona', destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-28', days: [{ date: '2028-02-28', max_walking_km: 1, items: [{ place_id: 'geo-1', start_time: '09:00', duration_minutes: 60 }, { place_id: 'geo-2', start_time: '11:00', duration_minutes: 60 }] }] })
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe('WALKING_LIMIT_UNVERIFIED')
  expect(create).not.toHaveBeenCalled()
})

it('rechecks the stored route when recovering a pending review', async () => {
  jest.spyOn(proposalService, 'getNewTripProposal').mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001', day_date: '2028-02-28', operations: [{ placeId: 'geo-1', name: 'Museum', longitude: 2.17, latitude: 41.4, startTime: '09:00', durationMinutes: 60 }, { placeId: 'geo-2', name: 'Cafe', longitude: 2.18, latitude: 41.4, startTime: '11:00', durationMinutes: 60 }], multi_day_operations: null } as never)
  jest.spyOn(routingService, 'walkingRoute').mockResolvedValue({ distanceMeters: 1000, durationSeconds: 600, legs: [{ distanceMeters: 1000, durationSeconds: 600 }], geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.4]] } })
  const response = await request(app).get('/api/ai/new-trip/proposals/00000000-0000-4000-8000-000000000001')
  expect(response.status).toBe(200)
  expect(response.body.proposal.schedule_reviews).toEqual([expect.objectContaining({ day_date: '2028-02-28', status: 'feasible', totalWalkingMeters: 1000 })])
})
