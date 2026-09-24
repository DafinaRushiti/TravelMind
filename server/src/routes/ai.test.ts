import express from 'express'
import request from 'supertest'
import * as aiService from '../services/ai-service'
import * as usageService from '../services/ai-usage-service'
import * as tripService from '../services/trip-service'
import * as planningContextService from '../services/planning-context-service'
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
  }, [], expect.any(AbortSignal))
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, reservationId, true)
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
  const context = { destination: 'Paris', start_date: '2026-10-02', end_date: '2026-10-06', interests: ['art'], pace: 'relaxed' as const, commitments: [] }
  jest.spyOn(planningContextService, 'extractPlanningContext').mockResolvedValue({ context, questions: [] })
  const response = await request(app).post('/api/ai/planning-context').send({ message: 'Paris October 2 to 6, 2026' })
  expect(response.status).toBe(200)
  expect(response.body.context).toEqual(context)
  expect(planningContextService.extractPlanningContext).toHaveBeenCalledWith('Paris October 2 to 6, 2026', expect.any(AbortSignal))
  expect(usageService.finishAiUsage).toHaveBeenCalledWith({}, reservationId, true)
})

it('rejects invalid trip briefs before provider usage', async () => {
  const response = await request(app).post('/api/ai/planning-context').send({ message: '' })
  expect(response.status).toBe(400)
  expect(usageService.reserveAiUsage).not.toHaveBeenCalled()
})
