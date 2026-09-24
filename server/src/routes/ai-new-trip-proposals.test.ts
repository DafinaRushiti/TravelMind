import express from 'express'
import request from 'supertest'
import * as previewService from '../services/trip-preview-service'
import * as placeService from '../services/place-service'
import * as proposalService from '../services/new-trip-proposal-service'
import { aiNewTripRouter } from './ai-new-trip'

jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { db: {}, userId: 'user-a' }; next() } }))
const app = express()
app.use(express.json())
app.use('/api/ai/new-trip', aiNewTripRouter)
const proposalId = '00000000-0000-4000-8000-000000000001'
const body = { title: 'Barcelona trip', destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', items: [{ place_id: 'geo-1', start_time: '09:00', duration_minutes: 60 }] }

afterEach(() => jest.restoreAllMocks())

it('stores only the newly verified place snapshot as a pending proposal', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', timezone: 'Europe/Madrid', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockResolvedValue({ external_place_id: 'geo-1', name: 'Verified museum', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona' })
  const create = jest.spyOn(proposalService, 'createNewTripProposal').mockResolvedValue({ id: proposalId } as Awaited<ReturnType<typeof proposalService.createNewTripProposal>>)
  const result = await request(app).post('/api/ai/new-trip/proposals').send(body)
  expect(result.status).toBe(201)
  expect(create).toHaveBeenCalledWith({}, expect.objectContaining({ destination_timezone: 'Europe/Madrid', operations: [expect.objectContaining({ placeId: 'geo-1', name: 'Verified museum', latitude: 41.4 })] }))
})

it('rejects stale or invented schedule IDs before storage', async () => {
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', timezone: 'Europe/Madrid', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false })
  jest.spyOn(placeService, 'getPlaceDetails').mockResolvedValue({ external_place_id: 'geo-different', name: 'Different place', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: null })
  const create = jest.spyOn(proposalService, 'createNewTripProposal')
  const result = await request(app).post('/api/ai/new-trip/proposals').send(body)
  expect(result.status).toBe(400)
  expect(create).not.toHaveBeenCalled()
})

it('confirms by stable proposal ID', async () => {
  const apply = jest.spyOn(proposalService, 'applyNewTripProposal').mockResolvedValue({ id: proposalId, status: 'applied', trip_id: '00000000-0000-4000-8000-000000000002', applied_at: '2028-02-28T12:00:00Z' } as Awaited<ReturnType<typeof proposalService.applyNewTripProposal>>)
  const result = await request(app).post(`/api/ai/new-trip/proposals/${proposalId}/apply`)
  expect(result.status).toBe(200)
  expect(result.body.proposal.trip_id).toBe('00000000-0000-4000-8000-000000000002')
  expect(apply).toHaveBeenCalledWith({}, proposalId)
})
