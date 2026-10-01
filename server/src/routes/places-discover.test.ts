import express from 'express'
import request from 'supertest'
import * as previewService from '../services/trip-preview-service'
import * as placeService from '../services/place-service'
import { placesRouter } from './places'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => {
  response.locals.auth = { db: {}, userId: 'user-a' }
  next()
} }))

const app = express()
app.use(express.json())
app.use('/api/places', placesRouter)
const body = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', category: 'sights' }

afterEach(() => jest.restoreAllMocks())

it('re-verifies the chosen city before searching and does not persist places', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [], saved: false })
  const search = jest.spyOn(placeService, 'searchPlaces').mockResolvedValue({ places: [] })
  const response = await request(app).post('/api/places/discover').send(body)
  expect(response.status).toBe(200)
  expect(previewService.previewTrip).toHaveBeenCalledWith(expect.objectContaining({ destination_id: 'city-1' }))
  expect(search).toHaveBeenCalledWith(2.17, 41.39, 'sights')
  expect(response.body.places).toEqual([])
})

it('rejects malformed input before calling providers', async () => {
  const preview = jest.spyOn(previewService, 'previewTrip')
  const response = await request(app).post('/api/places/discover').send({ ...body, category: 'hotels' })
  expect(response.status).toBe(400)
  expect(preview).not.toHaveBeenCalled()
})

it.each(['museums', 'beaches'])('accepts %s only after destination verification', async category => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [], saved: false })
  const search = jest.spyOn(placeService, 'searchPlaces').mockResolvedValue({ places: [] })
  expect((await request(app).post('/api/places/discover').send({ ...body, category })).status).toBe(200)
  expect(search).toHaveBeenCalledWith(2.17, 41.39, category)
})
