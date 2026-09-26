import express from 'express'
import request from 'supertest'
import * as trips from '../services/trip-service'
import * as photos from '../services/pexels-place-image-service'
import { tripsRouter } from './trips'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => {
  response.locals.auth = { db: {}, userId: 'owner' }; next()
} }))
const app = express()
app.use('/api/trips', tripsRouter)
const id = '11111111-1111-4111-8111-111111111111'
afterEach(() => jest.restoreAllMocks())

it('checks ownership before searching the stored destination', async () => {
  jest.spyOn(trips, 'getTrip').mockResolvedValue({ destination_name: 'Milan', destination_country: 'Italy' } as trips.Trip)
  const photo = jest.spyOn(photos, 'getPexelsDestinationImage').mockResolvedValue(null)
  expect((await request(app).get(`/api/trips/${id}/image`)).status).toBe(200)
  expect(trips.getTrip).toHaveBeenCalledWith({}, 'owner', id)
  expect(photo).toHaveBeenCalledWith('Milan', 'Italy')
  photo.mockClear()
  jest.spyOn(trips, 'getTrip').mockRejectedValue(new trips.TripServiceError('NOT_FOUND'))
  expect((await request(app).get(`/api/trips/${id}/image`)).status).toBe(404)
  expect((await request(app).get('/api/trips/invalid/image')).status).toBe(400)
  expect(photo).not.toHaveBeenCalled()
})
