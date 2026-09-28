import express from 'express'
import request from 'supertest'
import * as aiService from '../services/ai-service'
import * as usageService from '../services/ai-usage-service'
import * as tripService from '../services/trip-service'
import * as planningContextService from '../services/planning-context-service'
import * as previewService from '../services/trip-preview-service'
import * as itineraryService from '../services/itinerary-service'
import * as favoriteService from '../services/favorite-service'
import * as destinationService from '../services/destination-service'
import * as proposalService from '../services/ai-proposal-service'
import { aiRouter } from './ai'

jest.mock('../middleware/auth', () => ({
  requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => {
    response.locals.auth = { userId: 'user-a', db: {} }
    next()
  },
}))

const app = express()
app.use(express.json())
app.use('/api/ai', aiRouter)
const tripId = '00000000-0000-4000-8000-000000000001'
const reservationId = '00000000-0000-4000-8000-000000000002'

beforeEach(() => {
  jest.spyOn(aiService, 'aiConfigured').mockReturnValue(true)
  jest.spyOn(usageService, 'reserveAiUsage').mockResolvedValue(reservationId)
  jest.spyOn(usageService, 'finishAiUsage').mockResolvedValue()
  jest.spyOn(aiService, 'askAiGuide').mockResolvedValue('Visit the old town.')
  jest.spyOn(tripService, 'getTrip').mockResolvedValue({
    id: tripId, user_id: 'user-a', title: 'Trip', destination_name: 'Barcelona', destination_country: 'Spain',
    destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04',
    status: 'draft', revision: 1, created_at: '', updated_at: '',
  })
})
afterEach(() => jest.restoreAllMocks())

it('uses an owned trip as controlled context and finalizes the usage reservation', async () => {
  const response = await request(app).post('/api/ai/chat').send({ message: 'Where should I go?', trip_id: tripId, history: [] })
  expect(response.status).toBe(200)
  expect(response.body).toEqual({ reply: 'Visit the old town.' })
  expect(tripService.getTrip).toHaveBeenCalledWith({}, 'user-a', tripId)
  expect(aiService.askAiGuide).toHaveBeenCalledWith('Where should I go?', {
    destination: 'Barcelona', tripSummary: 'Trip dates 2026-10-01 through 2026-10-04; timezone Europe/Madrid.',
  }, [], expect.any(AbortSignal), 'en')
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, reservationId, true)
})

it('re-verifies an unsaved destination before allowing model-driven discovery', async () => {
  const selection = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01' }
  jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', timezone: 'Europe/Madrid', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }, days: [], saved: false } as never)
  const discover = jest.spyOn(aiService, 'askAiGuideWithDiscovery').mockResolvedValue({ reply: 'A verified museum is nearby.', places: [{ id: 'geo-1', name: 'Museum' }] } as never)
  const response = await request(app).post('/api/ai/chat').send({ message: 'What can I see?', destination_selection: selection })
  expect(response.status).toBe(200)
  expect(response.body).toMatchObject({ reply: 'A verified museum is nearby.', destination_id: 'city-1', places: [{ id: 'geo-1' }] })
  expect(previewService.previewTrip).toHaveBeenCalledWith(selection)
  expect(discover).toHaveBeenCalledWith('What can I see?', selection, { userId: 'user-a', db: {} }, [], expect.any(AbortSignal), 'en')
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, reservationId, true)
})

it('rejects mixed saved-trip and unsaved-city context before using AI', async () => {
  const response = await request(app).post('/api/ai/chat').send({ message: 'Hello', trip_id: tripId, destination_selection: { destination_id: 'city-1' } })
  expect(response.status).toBe(400)
  expect(usageService.reserveAiUsage).not.toHaveBeenCalled()
})

it('rejects malformed input before reserving or calling the provider', async () => {
  const response = await request(app).post('/api/ai/chat').send({ message: '', history: [] })
  expect(response.status).toBe(400)
  expect(usageService.reserveAiUsage).not.toHaveBeenCalled()
  expect(aiService.askAiGuide).not.toHaveBeenCalled()
})

it('returns a daily limit without calling the provider', async () => {
  jest.mocked(usageService.reserveAiUsage).mockRejectedValue(new usageService.AiUsageError('DAILY_LIMIT'))
  const response = await request(app).post('/api/ai/chat').send({ message: 'Hello' })
  expect(response.status).toBe(429)
  expect(response.body.error.code).toBe('AI_DAILY_LIMIT')
  expect(aiService.askAiGuide).not.toHaveBeenCalled()
})

it('returns a safe provider error and marks the reservation failed', async () => {
  jest.mocked(aiService.askAiGuide).mockRejectedValue(new aiService.AiProviderError('UNAVAILABLE'))
  const response = await request(app).post('/api/ai/chat').send({ message: 'Hello' })
  expect(response.status).toBe(502)
  expect(response.body.error.code).toBe('AI_UNAVAILABLE')
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, reservationId, false)
})

it('returns an unsaved structured trip brief and finalizes usage', async () => {
  const context = { destination: 'Paris', start_date: '2026-10-02', end_date: '2026-10-06', selected_day: null, interests: ['art'], pace: 'relaxed' as const, commitments: [] }
  jest.spyOn(planningContextService, 'extractPlanningContext').mockResolvedValue({ context, questions: [] })
  const response = await request(app).post('/api/ai/planning-context').send({ message: 'Paris October 2 to 6, 2026' })
  expect(response.status).toBe(200)
  expect(response.body.context).toEqual(context)
  expect(planningContextService.extractPlanningContext).toHaveBeenCalledWith('Paris October 2 to 6, 2026', undefined, expect.any(AbortSignal))
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, reservationId, true)
})

it('passes a validated corrected brief into the next clarification turn', async () => {
  const context = { destination: 'Lyon', start_date: '2026-10-02', end_date: '2026-10-06', selected_day: null, interests: ['art'], pace: 'relaxed' as const, commitments: [] }
  jest.spyOn(planningContextService, 'extractPlanningContext').mockResolvedValue({ context: { ...context, selected_day: '2026-10-04' }, questions: [] })
  const response = await request(app).post('/api/ai/planning-context').send({ message: 'Plan October 4 first', context })
  expect(response.status).toBe(200)
  expect(response.body.context.selected_day).toBe('2026-10-04')
  expect(planningContextService.extractPlanningContext).toHaveBeenCalledWith('Plan October 4 first', context, expect.any(AbortSignal))
  const invalid = await request(app).post('/api/ai/planning-context').send({ message: 'Continue', context: { ...context, selected_day: '2026-10-09' } })
  expect(invalid.status).toBe(400)
})

it('rejects invalid trip briefs before provider usage', async () => {
  const response = await request(app).post('/api/ai/planning-context').send({ message: '' })
  expect(response.status).toBe(400)
  expect(usageService.reserveAiUsage).not.toHaveBeenCalled()
})

it('turns an authorized chat tool call into an exact pending preview without applying it', async () => {
  const oldKey = process.env.OPENROUTER_API_KEY
  const oldModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test/model'
  const dayId = '00000000-0000-4000-8000-000000000003'
  const favoriteId = '00000000-0000-4000-8000-000000000004'
  const args = { trip_id: tripId, day_id: dayId, favorite_id: favoriteId, expected_revision: 1, start_time: '10:30', duration_minutes: 60 }
  jest.spyOn(itineraryService, 'getItinerary').mockResolvedValue({
    trip: { id: tripId, revision: 1, destination_name: 'Barcelona', destination_country: 'Spain' },
    days: [{ id: dayId, date: '2026-10-01', items: [] }],
  } as never)
  jest.spyOn(destinationService, 'resolveDestinationCenter').mockResolvedValue({ latitude: 41.39, longitude: 2.17 })
  jest.spyOn(favoriteService, 'listFavorites').mockResolvedValue({ favorites: [{ id: favoriteId, name: 'Museum', address: 'Barcelona', external_place_id: 'geo-1' }] } as never)
  jest.spyOn(favoriteService, 'getFavorite').mockResolvedValue({ id: favoriteId, name: 'Museum', address: 'Barcelona', external_place_id: 'geo-1', latitude: 41.4, longitude: 2.17 } as never)
  const create = jest.spyOn(proposalService, 'createAiProposal').mockResolvedValue({ id: 'proposal-1', trip_id: tripId, base_revision: 1, status: 'pending', expires_at: '2026-10-01T00:00:00Z' } as never)
  const apply = jest.spyOn(proposalService, 'applyAiProposal')
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'propose_saved_place_addition', arguments: JSON.stringify(args) } }] } }] }) } as Response)
  try {
    const response = await request(app).post('/api/ai/chat').send({ message: 'Add the museum', trip_id: tripId, day_id: dayId })
    expect(response.status).toBe(200)
    expect(response.body.proposal).toMatchObject({ id: 'proposal-1', status: 'pending', items: [{ day_id: dayId, favorite_id: favoriteId, name: 'Museum', start_time: '10:30', duration_minutes: 60 }] })
    expect(create).toHaveBeenCalledWith({}, tripId, 1, [{ dayId, favoriteId, startTime: '10:30', durationMinutes: 60 }])
    expect(apply).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  } finally {
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = oldKey
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL
    else process.env.OPENROUTER_MODEL = oldModel
  }
})
