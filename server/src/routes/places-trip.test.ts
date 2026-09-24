import express from 'express'
import request from 'supertest'
import * as tripService from '../services/trip-service'
import * as destinationService from '../services/destination-service'
import * as placeService from '../services/place-service'
import { placesRouter } from './places'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => {
  response.locals.auth = { db: {}, userId: 'user-a' }
  next()
} }))

const app = express()
app.use('/api/places', placesRouter)
const tripId = '11111111-1111-4111-8111-111111111111'
afterEach(() => jest.restoreAllMocks())

it('finds only nearby verified candidates for an owned trip', async () => {
  jest.spyOn(tripService, 'getTrip').mockResolvedValue({ destination_name: 'Barcelona', destination_country: 'Spain' } as never)
  jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
  const search = jest.spyOn(placeService, 'searchPlaces').mockResolvedValue({ places: [
    { id: 'geo-near', name: 'Museum', latitude: 41.4, longitude: 2.17 },
    { id: 'geo-far', name: 'Paris museum', latitude: 48.86, longitude: 2.34 },
  ] } as never)
  const result = await request(app).get(`/api/places/trip/${tripId}?category=sights`)
  expect(result.status).toBe(200)
  expect(result.body.places).toEqual([expect.objectContaining({ id: 'geo-near' })])
  expect(tripService.getTrip).toHaveBeenCalledWith({}, 'user-a', tripId)
  expect(search).toHaveBeenCalledWith(2.17, 41.39, 'sights')
})

it('rejects invalid and unowned trip searches before provider calls', async () => {
  const search = jest.spyOn(placeService, 'searchPlaces')
  expect((await request(app).get(`/api/places/trip/${tripId}?category=hotels`)).status).toBe(400)
  jest.spyOn(tripService, 'getTrip').mockRejectedValue(new tripService.TripServiceError('NOT_FOUND'))
  expect((await request(app).get(`/api/places/trip/${tripId}?category=sights`)).status).toBe(404)
  expect(search).not.toHaveBeenCalled()
})
