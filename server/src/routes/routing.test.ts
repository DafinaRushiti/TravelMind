import express from 'express'
import request from 'supertest'
import * as itineraryService from '../services/itinerary-service'
import * as routingService from '../services/routing-service'
import { TripServiceError } from '../services/trip-service'
import { routingRouter } from './routing'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { userId: 'user-a', db: {} }; next() } }))

const app = express()
app.use(express.json())
app.use('/api', routingRouter)
const tripId = '00000000-0000-4000-8000-000000000001'
const dayId = '00000000-0000-4000-8000-000000000002'
const stopId = '00000000-0000-4000-8000-000000000003'
const path = `/api/trips/${tripId}/days/${dayId}/directions`
const body = { target_item_id: stopId, position: { latitude: 45.46, longitude: 9.19 } }

afterEach(() => jest.restoreAllMocks())

it.each([
  ['TOO_FAR', 'WALKING_POSITION_TOO_FAR'],
  ['NO_ROUTE', 'WALKING_ROUTE_NOT_FOUND'],
] as const)('explains %s without calling it a temporary outage', async (reason, code) => {
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ days: [{ id: dayId, items: [{ id: stopId, title: 'Duomo', place_latitude: 45.4642, place_longitude: 9.1916 }] }] } as never)
  jest.spyOn(routingService, 'walkingDirections').mockRejectedValue(new routingService.RoutingProviderError(reason))
  const response = await request(app).post(path).send(body)
  expect(response.status).toBe(422)
  expect(response.body.error.code).toBe(code)
})

it('routes only to a mapped stop in the owned itinerary', async () => {
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ days: [{ id: dayId, items: [{ id: stopId, title: 'Duomo', place_latitude: 45.4642, place_longitude: 9.1916 }] }] } as never)
  const directions = jest.spyOn(routingService, 'walkingDirections').mockResolvedValue({ distanceMeters: 180, durationSeconds: 150, geometry: { type: 'LineString', coordinates: [[9.19, 45.46], [9.1916, 45.4642]] }, steps: [{ instruction: 'Walk north', distanceMeters: 180, durationSeconds: 150 }] })
  const response = await request(app).post(path).send(body)
  expect(response.status).toBe(200)
  expect(response.body.destination.name).toBe('Duomo')
  expect(response.body.directions.steps[0].instruction).toBe('Walk north')
  expect(directions).toHaveBeenCalledWith([9.19, 45.46], [9.1916, 45.4642])
  expect(await request(app).post(path).send({ ...body, target_item_id: tripId })).toMatchObject({ status: 404 })
  expect(directions).toHaveBeenCalledTimes(1)
})

it('rejects invalid or unowned directions before contacting Mapbox', async () => {
  const directions = jest.spyOn(routingService, 'walkingDirections')
  expect((await request(app).post(path).send({ ...body, position: { latitude: 99, longitude: 9.19 } })).status).toBe(400)
  jest.spyOn(itineraryService, 'getItinerary').mockRejectedValue(new TripServiceError('NOT_FOUND'))
  expect((await request(app).post(path).send(body)).status).toBe(404)
  expect(directions).not.toHaveBeenCalled()
})
