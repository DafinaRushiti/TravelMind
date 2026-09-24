import express from 'express'
import request from 'supertest'
import * as tripService from '../services/trip-service'
import * as destinationService from '../services/destination-service'
import * as favoriteService from '../services/favorite-service'
import { favoritesRouter } from './favorites'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => {
  response.locals.auth = { db: {}, userId: 'user-a' }
  next()
} }))

const app = express()
app.use('/api/favorites', favoritesRouter)
const tripId = '00000000-0000-4000-8000-000000000001'

afterEach(() => jest.restoreAllMocks())

it('uses the owned trip destination to filter the saved collection', async () => {
  jest.spyOn(tripService, 'getTrip').mockResolvedValue({ id: tripId, user_id: 'user-a', title: 'Trip', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04', status: 'draft', revision: 0, created_at: '', updated_at: '' })
  jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
  jest.spyOn(favoriteService, 'listFavorites').mockResolvedValue({ favorites: [], page: 1, hasMore: false })
  const response = await request(app).get(`/api/favorites?page=1&trip_id=${tripId}`)
  expect(response.status).toBe(200)
  expect(tripService.getTrip).toHaveBeenCalledWith({}, 'user-a', tripId)
  expect(destinationService.resolveDestinationCenter).toHaveBeenCalledWith('Barcelona', 'Spain')
  expect(favoriteService.listFavorites).toHaveBeenCalledWith({}, 'user-a', 1, { latitude: 41.39, longitude: 2.17 })
})

it('does not reveal or filter using another user’s trip', async () => {
  jest.spyOn(tripService, 'getTrip').mockRejectedValue(new tripService.TripServiceError('NOT_FOUND'))
  const list = jest.spyOn(favoriteService, 'listFavorites')
  const response = await request(app).get(`/api/favorites?trip_id=${tripId}`)
  expect(response.status).toBe(404)
  expect(list).not.toHaveBeenCalled()
})
