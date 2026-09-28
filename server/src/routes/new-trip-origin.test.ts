import express from 'express'
import request from 'supertest'
import * as destinations from '../services/trip-preview-service'
import * as origins from '../services/trip-origin-service'
import * as places from '../services/place-service'
import * as routes from '../services/routing-service'
import * as proposals from '../services/new-trip-proposal-service'
import * as dayAi from '../services/new-trip-day-service'
import { aiNewTripRouter } from './ai-new-trip'
jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { db: {}, userId: 'owner' }; next() } }))
const app = express(); app.use(express.json()); app.use('/api', aiNewTripRouter)
const origin = { query: 'Hotel', name: 'Verified Hotel', address: 'Milan', external_place_id: 'hotel', latitude: 45.46, longitude: 9.19, kind: 'stay' as const, provider: 'geoapify' as const, return_to_origin: true }
const selection = { destination_id: 'city', destination_name: 'Milan', destination_country: 'Italy', start_date: '2030-05-10', end_date: '2030-05-10', origin: { query: 'Hotel', place_id: 'hotel', kind: 'stay', return_to_origin: true } }
const item = { place_id: 'museum', start_time: '10:00', duration_minutes: 60 }
const reviewBody = { ...selection, day_date: '2030-05-10', place_ids: ['museum'], items: [item], request: 'Review unchanged stops and times' }
beforeEach(() => {
  jest.spyOn(destinations, 'previewTrip').mockResolvedValue({ destination: { id: 'city', name: 'Milan', country: 'Italy', timezone: 'Europe/Rome', latitude: 45.46, longitude: 9.19, provider: 'Mapbox' }, days: [{ date: '2030-05-10', day_number: 1 }], saved: false })
  jest.spyOn(origins, 'verifyNewTripOrigin').mockResolvedValue(origin)
  jest.spyOn(places, 'getPlaceDetails').mockResolvedValue({ external_place_id: 'museum', name: 'Verified Museum', address: 'Milan', latitude: 45.47, longitude: 9.2, category: 'tourism.sights' })
  jest.spyOn(routes, 'walkingRoute').mockResolvedValue({ distanceMeters: 1000, durationSeconds: 600, legs: [{ distanceMeters: 500, durationSeconds: 300 }, { distanceMeters: 500, durationSeconds: 300 }], geometry: { type: 'LineString', coordinates: [[9.19, 45.46], [9.2, 45.47], [9.19, 45.46]] } })
})
afterEach(() => jest.restoreAllMocks())
it('recalculates initial and explicitly selected return walking while preserving manually edited times', async () => {
  const ai = jest.spyOn(dayAi, 'generateNewTripDay')
  const reply = await request(app).post('/api/review-day-preview').send(reviewBody)
  expect(reply.status).toBe(200)
  expect(reply.body.preview).toMatchObject({ origin, items: [item], schedule_review: { status: 'feasible', totalWalkingMeters: 1000 } })
  expect(routes.walkingRoute).toHaveBeenCalledWith([[9.19, 45.46], [9.2, 45.47], [9.19, 45.46]])
  expect(ai).not.toHaveBeenCalled()
  expect(reply.body.preview.schedule_review.note).toContain('09:55')
})
it('does not accept client-supplied coordinates or silently accept an origin-inclusive walking limit failure', async () => {
  expect((await request(app).post('/api/review-day-preview').send({ ...reviewBody, origin: { ...selection.origin, latitude: 1 } })).status).toBe(400)
  const reply = await request(app).post('/api/review-day-preview').send({ ...reviewBody, constraints: { pace: 'balanced', foodStop: false, startTime: '08:00', endTime: '20:00', maxWalkingKm: 0.5, maxLegMeters: null } })
  expect(reply.status).toBe(422)
  expect(reply.body.error.code).toBe('WALKING_LIMIT_UNVERIFIED')
})
it('stores and recovers the verified origin in the exact final proposal review', async () => {
  const create = jest.spyOn(proposals, 'createMultiDayTripProposal').mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001', origin } as never)
  const reply = await request(app).post('/api/multi-day-proposals').send({ ...selection, title: 'Milan trip', days: [{ date: '2030-05-10', items: [item] }] })
  expect(reply.status).toBe(201)
  expect(create).toHaveBeenCalledWith({}, expect.objectContaining({ origin, operations: [expect.objectContaining({ name: 'Verified Museum' })] }))
  jest.spyOn(proposals, 'getNewTripProposal').mockResolvedValue({ origin, multi_day_operations: [{ dayDate: '2030-05-10', name: 'Verified Museum', longitude: 9.2, latitude: 45.47, startTime: '10:00', durationMinutes: 60 }] } as never)
  expect((await request(app).get('/api/proposals/00000000-0000-4000-8000-000000000001')).body.proposal.schedule_reviews[0].totalWalkingMeters).toBe(1000)
})
