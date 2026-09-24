import express from 'express'
import request from 'supertest'
import * as aiService from '../services/ai-service'
import * as usageService from '../services/ai-usage-service'
import * as previewService from '../services/trip-preview-service'
import * as placeService from '../services/place-service'
import * as dayService from '../services/new-trip-day-service'
import * as routingService from '../services/routing-service'
import { aiNewTripRouter } from './ai-new-trip'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { db: {}, userId: 'user-a' }; next() } }))
const app = express()
app.use(express.json())
app.use('/api/ai/new-trip', aiNewTripRouter)
const body = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', place_ids: ['geo-1'], preferences: '' }

afterEach(() => jest.restoreAllMocks())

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
  expect(generate).toHaveBeenCalledWith('2028-02-28', 'Barcelona', '', [expect.objectContaining({ id: 'geo-1' })], expect.any(AbortSignal))
  expect(route).not.toHaveBeenCalled()
})

it('rejects duplicate place IDs before provider or model work', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  const preview = jest.spyOn(previewService, 'previewTrip')
  const response = await request(app).post('/api/ai/new-trip/day-preview').send({ ...body, place_ids: ['geo-1', 'geo-1'] })
  expect(response.status).toBe(400)
  expect(preview).not.toHaveBeenCalled()
})
