import express from 'express'
import request from 'supertest'
import * as journey from '../services/journey-service'
import * as guide from '../services/place-guide-service'
import * as web from '../services/place-web-source-service'
import * as usage from '../services/ai-usage-service'
import { journeyRouter } from './journey'
jest.mock('../middleware/auth', () => ({ requireAuth: (_request: express.Request, response: express.Response, next: express.NextFunction) => { response.locals.auth = { db: {}, userId: 'owner' }; next() } }))
const app = express(); app.use(express.json()); app.use('/api', journeyRouter)
const path = '/api/trips/00000000-0000-4000-8000-000000000001/days/00000000-0000-4000-8000-000000000002/journey/guide'
const stop = { id: 'stop', title: 'Aurora', place_latitude: null, place_longitude: null, place_address: 'Mother Teresa Boulevard', place_category: 'catering.restaurant', external_place_id: null }
const owned = { journey: { current_item_id: 'stop', progress: { stop: 'arrived' } }, itineraryChanged: false, day: { items: [stop] }, trip: { destination_name: 'Pristina', destination_country: 'Kosovo' } }
beforeEach(() => {
  jest.spyOn(journey, 'readJourney').mockResolvedValue(owned as never)
  jest.spyOn(guide, 'retrieveGuideSources').mockResolvedValue([])
  jest.spyOn(web, 'webGuideEnabled').mockReturnValue(true)
  jest.spyOn(web, 'retrieveWebGuideSources').mockResolvedValue([])
  jest.spyOn(usage, 'reserveAiUsage').mockResolvedValue('reservation')
  jest.spyOn(usage, 'finishAiUsage').mockResolvedValue()
})
afterEach(() => jest.restoreAllMocks())
it('reserves usage before paid web retrieval and finalizes a useful missing-source answer', async () => {
  const response = await request(app).post(path).send({ message: 'Tell me about this place' })
  expect(response.status).toBe(200)
  expect(response.body).toMatchObject({ grounded: false, place: { destination: 'Pristina' } })
  expect(usage.reserveAiUsage).toHaveBeenCalledTimes(1)
  expect(jest.mocked(usage.reserveAiUsage).mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(web.retrieveWebGuideSources).mock.invocationCallOrder[0])
  expect(usage.finishAiUsage).toHaveBeenCalledWith({}, 'reservation', true)
})
it('uses the requested language for a missing-source answer and rejects unsupported languages', async () => {
  jest.mocked(web.webGuideEnabled).mockReturnValue(false)
  const german = await request(app).post(path).send({ message: 'Tell me about this place', language: 'de' })
  expect(german.status).toBe(200)
  expect(german.body.explanation).toContain('keine ausreichend passende Quelle')
  expect(german.body.explanation).toContain('Aurora')
  expect((await request(app).post(path).send({ message: 'Tell me about this place', language: 'fr' })).status).toBe(400)
})
it('does not call paid search when quota is exhausted or arrival is unconfirmed', async () => {
  jest.mocked(usage.reserveAiUsage).mockRejectedValue(new usage.AiUsageError('DAILY_LIMIT'))
  expect((await request(app).post(path).send({ message: 'History?' })).status).toBe(429)
  expect(web.retrieveWebGuideSources).not.toHaveBeenCalled()
  jest.mocked(journey.readJourney).mockResolvedValue({ ...owned, journey: { current_item_id: 'stop', progress: {} } } as never)
  expect((await request(app).post(path).send({ message: 'History?' })).status).toBe(409)
})
it('uses web excerpts for a cited explanation and skips web search when Wikipedia matches', async () => {
  const sources = [{ title: 'Aurora', url: 'https://wolt.com/aurora', extract: 'Aurora restaurant in Pristina.', license: 'Business listing' }]
  jest.mocked(web.retrieveWebGuideSources).mockResolvedValue(sources)
  jest.spyOn(guide, 'explainJourneyStop').mockResolvedValue({ explanation: 'A local restaurant.', grounded: true, notice: [], sources })
  expect((await request(app).post(path).send({ message: 'Explain this place' })).body.grounded).toBe(true)
  expect(guide.explainJourneyStop).toHaveBeenCalledWith(stop, 'Explain this place', sources, 'en')
  jest.mocked(web.retrieveWebGuideSources).mockClear()
  jest.mocked(guide.retrieveGuideSources).mockResolvedValue(sources)
  expect((await request(app).post(path).send({ message: 'Explain this place' })).status).toBe(200)
  expect(web.retrieveWebGuideSources).not.toHaveBeenCalled()
})


it('explains an explicitly selected owned stop before starting without changing progress', async () => {
  const id = '00000000-0000-4000-8000-000000000003'
  jest.mocked(journey.readJourney).mockResolvedValue({ ...owned, journey: null, day: { items: [{ ...stop, id }] } } as never)
  const advance = jest.spyOn(journey, 'advanceJourney')
  const response = await request(app).post(path).send({ message: 'Explain this place', item_id: id })
  expect(response.status).toBe(200)
  expect(response.body.item_id).toBe(id)
  expect(advance).not.toHaveBeenCalled()
})
it('explains a selected future stop without changing the current stop or requiring arrival', async () => {
  const id = '00000000-0000-4000-8000-000000000003'
  jest.mocked(journey.readJourney).mockResolvedValue({ ...owned, day: { items: [stop, { ...stop, id, title: 'Museum' }] } } as never)
  const response = await request(app).post(path).send({ message: 'Tell me more', item_id: id })
  expect(response.status).toBe(200)
  expect(response.body).toMatchObject({ item_id: id, name: 'Museum' })
})
it('rejects a selected stop outside the owned day before using sources or AI quota', async () => {
  const response = await request(app).post(path).send({ message: 'Explain', item_id: '00000000-0000-4000-8000-000000000003' })
  expect(response.status).toBe(404)
  expect(guide.retrieveGuideSources).not.toHaveBeenCalled()
  expect(usage.reserveAiUsage).not.toHaveBeenCalled()
})
it('does not expose another owner trip through an explicit stop request', async () => {
  const { TripServiceError } = await import('../services/trip-service')
  jest.mocked(journey.readJourney).mockRejectedValue(new TripServiceError('NOT_FOUND'))
  const response = await request(app).post(path).send({ message: 'Explain', item_id: '00000000-0000-4000-8000-000000000003' })
  expect(response.status).toBe(404)
  expect(usage.reserveAiUsage).not.toHaveBeenCalled()
})
