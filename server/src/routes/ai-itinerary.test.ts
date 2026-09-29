import express from 'express'
import request from 'supertest'
import * as itineraryService from '../services/itinerary-service'
import * as destinationService from '../services/destination-service'
import * as favoriteService from '../services/favorite-service'
import * as generationService from '../services/itinerary-generation-service'
import * as aiService from '../services/ai-service'
import * as proposalService from '../services/ai-proposal-service'
import * as savedPlanService from '../services/saved-plan-proposal-service'
import { SavedDayPlanningError } from '../services/saved-day-planning-service'
import * as usageService from '../services/ai-usage-service'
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

it('checks the requested saved trip days before reserving a paid AI request', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ trip: { id: tripId }, days: [{ id: dayId, items: [] }] } as never)
  const reserve = jest.spyOn(usageService, 'reserveAiUsage')
  const prepare = jest.spyOn(savedPlanService, 'prepareSavedPlanProposal')
  const response = await request(app).post('/api/ai/itinerary/day-proposals').send({ trip_id: tripId, day_ids: ['00000000-0000-4000-8000-000000000099'], preferences: 'two meals and one coffee' })
  expect(response.status).toBe(404)
  expect(reserve).not.toHaveBeenCalled()
  expect(prepare).not.toHaveBeenCalled()
})
it('offers retry for invalid model output without claiming the requested stops cannot fit', async () => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ trip: { id: tripId }, days: [{ id: dayId, items: [] }] } as never)
  jest.spyOn(usageService, 'reserveAiUsage').mockResolvedValue('reservation')
  jest.spyOn(usageService, 'finishAiUsage').mockResolvedValue(undefined)
  jest.spyOn(savedPlanService, 'prepareSavedPlanProposal').mockRejectedValue(new SavedDayPlanningError('INVALID_OUTPUT', 'places'))
  const response = await request(app).post('/api/ai/itinerary/day-proposals').send({ trip_id: tripId, day_ids: [dayId], preferences: 'two meals and one coffee' })
  expect(response.status).toBe(502)
  expect(response.body.error).toMatchObject({ code: 'SAVED_DAY_INVALID_OUTPUT', details: { stage: 'places' } })
  expect(response.body.error.message).toMatch(/Try again/)
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, 'reservation', false)
})

it('returns an owned proposal with readable exact stop details for refresh recovery', async () => {
  const proposalId = '00000000-0000-4000-8000-000000000003'
  const favoriteId = '00000000-0000-4000-8000-000000000004'
  jest.spyOn(proposalService, 'getAiProposal').mockResolvedValue({ id: proposalId, trip_id: tripId, status: 'pending', expires_at: '2028-03-01T00:00:00Z', operations: [{ dayId, favoriteId, startTime: '10:00', durationMinutes: 60 }] } as never)
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({ trip: { id: tripId }, days: [{ id: dayId, date: '2028-02-28', items: [] }] } as never)
  jest.spyOn(favoriteService, 'getFavorite').mockResolvedValue({ id: favoriteId, name: 'Museum', address: 'Barcelona' } as never)
  const response = await request(app).get(`/api/ai/itinerary/proposals/${proposalId}`)
  expect(response.status).toBe(200)
  expect(response.body.proposal.items).toEqual([{ day_id: dayId, date: '2028-02-28', favorite_id: favoriteId, name: 'Museum', address: 'Barcelona', start_time: '10:00', duration_minutes: 60 }])
  expect(proposalService.getAiProposal).toHaveBeenCalledWith({}, 'user-a', proposalId)
  expect(favoriteService.getFavorite).toHaveBeenCalledWith({}, 'user-a', favoriteId)
})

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


it('checks a saved-day proposal without reserving AI usage or applying changes', async () => {
  const read = jest.spyOn(savedPlanService, 'getSavedPlanProposal').mockResolvedValue({ id: tripId, trip_id: tripId, base_revision: 1, status: 'applied', expires_at: '2099-01-01', applied_revision: 2, days: [] })
  const apply = jest.spyOn(savedPlanService, 'applySavedPlanProposal')
  const reserve = jest.spyOn(usageService, 'reserveAiUsage')
  const result = await request(app).get(`/api/ai/itinerary/day-proposals/${tripId}`)
  expect(result.status).toBe(200)
  expect(result.body.proposal.status).toBe('applied')
  expect(read).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-a' }), tripId)
  expect(apply).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled()
})

it('rejects invalid saved-day status IDs without reading storage', async () => {
  const read = jest.spyOn(savedPlanService, 'getSavedPlanProposal')
  expect((await request(app).get('/api/ai/itinerary/day-proposals/invalid')).status).toBe(400)
  expect(read).not.toHaveBeenCalled()
})
