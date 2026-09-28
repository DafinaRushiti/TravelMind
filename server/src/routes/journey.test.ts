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
  expect(guide.explainJourneyStop).toHaveBeenCalledWith(stop, 'Explain this place', sources)
  jest.mocked(web.retrieveWebGuideSources).mockClear()
  jest.mocked(guide.retrieveGuideSources).mockResolvedValue(sources)
  expect((await request(app).post(path).send({ message: 'Explain this place' })).status).toBe(200)
  expect(web.retrieveWebGuideSources).not.toHaveBeenCalled()
})
