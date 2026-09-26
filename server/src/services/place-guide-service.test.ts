import { explainJourneyStop, resolveJourneyReference, retrieveGuideSources } from './place-guide-service'
import { fetchProvider } from './provider-request'
import { fetchAiProvider } from './ai-provider-request'
jest.mock('./provider-request')
jest.mock('./ai-provider-request')
const stop = { title: 'Duomo di Milano', place_latitude: 45.464, place_longitude: 9.191 }
const article = { title: 'Milan Cathedral', fullurl: 'https://en.wikipedia.org/wiki/Milan_Cathedral', extract: 'A Gothic cathedral in Milan. Construction began in 1386. '.repeat(5), coordinates: [{ lat: 45.464, lon: 9.191 }] }
beforeEach(() => { jest.resetAllMocks(); process.env.OPENROUTER_API_KEY = 'test'; process.env.OPENROUTER_MODEL = 'test' })
it('resolves Duomo aliases and leaves ambiguous matches for the user', () => {
  const stops = [{ id: 'one', title: 'Duomo di Milano' }, { id: 'two', title: 'Duomo Museum' }]
  expect(resolveJourneyReference("I'm at the Duomo", stops)).toHaveLength(2)
  expect(resolveJourneyReference("I'm at the Duomo di Milano", stops)).toEqual([stops[0]])
  expect(resolveJourneyReference("I'm at nowhere", stops)).toEqual([])
})
it('requires a name and nearby-coordinate match and rejects ambiguity/disambiguation', async () => {
  jest.mocked(fetchProvider).mockResolvedValue({ ok: true, json: async () => ({ query: { pages: [article] } }) } as Response)
  expect(await retrieveGuideSources(stop)).toHaveLength(1)
  jest.mocked(fetchProvider).mockResolvedValue({ ok: true, json: async () => ({ query: { pages: [{ ...article, coordinates: [{ lat: 40, lon: 5 }] }] } }) } as Response)
  expect(await retrieveGuideSources(stop)).toEqual([])
  jest.mocked(fetchProvider).mockResolvedValue({ ok: true, json: async () => ({ query: { pages: [article, article] } }) } as Response)
  expect(await retrieveGuideSources(stop)).toEqual([])
})
it('returns an honest missing-source state and validates AI citations', async () => {
  expect((await explainJourneyStop(stop, 'History?', [])).grounded).toBe(false)
  expect(fetchAiProvider).not.toHaveBeenCalled()
  const source = { title: article.title, url: article.fullurl, extract: article.extract, license: 'CC BY-SA' }
  jest.mocked(fetchAiProvider).mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ explanation: 'Construction began in 1386.', notice: ['Gothic architecture'], source_ids: [0] }) } }] }) } as Response)
  expect(await explainJourneyStop(stop, 'History?', [source])).toMatchObject({ grounded: true, sources: [{ title: article.title }] })
  jest.mocked(fetchAiProvider).mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ explanation: 'Unsupported', notice: [], source_ids: [99] }) } }] }) } as Response)
  await expect(explainJourneyStop(stop, 'History?', [source])).rejects.toThrow('Invalid source citation')
})
