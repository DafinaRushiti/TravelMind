import express from 'express'
import request from 'supertest'
import * as itineraryService from '../services/itinerary-service'
import * as destinationService from '../services/destination-service'
import * as favoriteService from '../services/favorite-service'
import * as generationService from '../services/itinerary-generation-service'
import * as aiService from '../services/ai-service'
import { aiItineraryRouter } from './ai-itinerary'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => {
  response.locals.auth = { db: {}, userId: 'user-a' }
  next()
} }))

const app = express()
app.use(express.json())
app.use('/api/ai/itinerary', aiItineraryRouter)
const tripId = '00000000-0000-4000-8000-000000000001'
const dayId = '00000000-0000-4000-8000-000000000002'

afterEach(() => jest.restoreAllMocks())

it('never offers saved places from another city as AI itinerary candidates', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ trip: { id: tripId, user_id: 'user-a', title: 'Trip', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04', status: 'draft', revision: 0, created_at: '', updated_at: '' }, days: [{ id: dayId, trip_id: tripId, date: '2026-10-01', day_number: 1, created_at: '', items: [] }] })
  jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
  jest.spyOn(favoriteService, 'listFavorites').mockResolvedValue({ favorites: [], page: 1, hasMore: false })
  const generate = jest.spyOn(generationService, 'generateItinerary')
  const response = await request(app).post('/api/ai/itinerary/proposals').send({ trip_id: tripId, day_id: dayId })
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe('NO_SAVED_PLACES')
  expect(favoriteService.listFavorites).toHaveBeenCalledWith({}, 'user-a', 1, { latitude: 41.39, longitude: 2.17 })
  expect(generate).not.toHaveBeenCalled()
})
