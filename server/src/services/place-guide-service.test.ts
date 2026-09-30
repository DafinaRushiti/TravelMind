import { explainJourneyStop, resolveJourneyReference, retrieveGuideSources } from './place-guide-service'
import { fetchProvider } from './provider-request'
import { fetchAiProvider } from './ai-provider-request'
jest.mock('./provider-request')
jest.mock('./ai-provider-request')
const stop = { title: 'Duomo di Milano', place_latitude: 45.464, place_longitude: 9.191 }
const article = { title: 'Milan Cathedral', fullurl: 'https://en.wikipedia.org/wiki/Milan_Cathedral', extract: 'A Gothic cathedral in Milan. Construction began in 1386. '.repeat(5), coordinates: [{ lat: 45.464, lon: 9.191 }] }
beforeEach(() => { jest.resetAllMocks(); process.env.OPENROUTER_API_KEY = 'test'; process.env.OPENROUTER_MODEL = 'test' })
it('accepts an exact-name article with city evidence even without coordinates', async () => {
  jest.mocked(fetchProvider).mockImplementation(async input => {
    const url = new URL(String(input))
    return { ok: true, json: async () => ({ query: { pages: url.searchParams.get('generator') === 'search' && url.hostname === 'en.wikipedia.org' ? [{ title: 'Aurora', fullurl: 'https://en.wikipedia.org/wiki/Aurora', extract: 'Aurora is a restaurant in Prishtina, Kosovo. '.repeat(5) }] : [] } }) } as Response
  })
  expect(await retrieveGuideSources({ title: 'Aurora', place_latitude: 42.66, place_longitude: 21.16 }, { destination: 'Pristina', country: 'Kosovo', category: 'catering.restaurant' })).toHaveLength(1)
  expect(await retrieveGuideSources({ title: 'Aurora', place_latitude: 45.46, place_longitude: 9.19 }, { destination: 'Milan', country: 'Italy', category: 'catering.restaurant' })).toEqual([])
})
it('continues name searches when the nearby provider lookup fails', async () => {
  jest.mocked(fetchProvider).mockImplementation(async input => {
    const url = new URL(String(input))
    if (url.searchParams.get('generator') === 'geosearch') throw new Error('Temporary nearby lookup failure')
    return { ok: true, json: async () => ({ query: { pages: url.hostname === 'en.wikipedia.org' ? [article] : [] } }) } as Response
  })
  expect(await retrieveGuideSources(stop, { destination: 'Milan', country: 'Italy' })).toHaveLength(1)
})
it('does not treat ungeotagged chain history as a specific restaurant branch', async () => {
  jest.mocked(fetchProvider).mockResolvedValue({ ok: true, json: async () => ({ query: { pages: [{ title: 'Aurora', fullurl: 'https://en.wikipedia.org/wiki/Aurora', extract: 'Aurora is a restaurant chain founded in Pristina with branches in several cities. '.repeat(3) }] } }) } as Response)
  expect(await retrieveGuideSources({ title: 'Aurora', place_latitude: 42.66, place_longitude: 21.16 }, { destination: 'Pristina', country: 'Kosovo', category: 'catering.restaurant' })).toEqual([])
})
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

it('searches the local language by name and city when English nearby results miss the place', async () => {
  jest.mocked(fetchProvider).mockImplementation(async input => {
    const url = new URL(String(input))
    return { ok: true, json: async () => ({ query: { pages: url.hostname === 'it.wikipedia.org' ? [{ ...article, title: 'Duomo di Milano', fullurl: 'https://it.wikipedia.org/wiki/Duomo_di_Milano' }] : [] } }) } as Response
  })
  const result = await retrieveGuideSources(stop, { destination: 'Milan', country: 'Italy' })
  expect(result[0].url).toBe('https://it.wikipedia.org/wiki/Duomo_di_Milano')
  const urls = jest.mocked(fetchProvider).mock.calls.map(call => new URL(String(call[0])))
  expect(urls[0].searchParams.get('exlimit')).toBe('max')
  expect(urls[1].searchParams.get('gsrsearch')).toContain('Milan')
})

it('does not use a nearby landmark article to explain a similarly named restaurant', async () => {
  jest.mocked(fetchProvider).mockResolvedValue({ ok: true, json: async () => ({ query: { pages: [article] } }) } as Response)
  expect(await retrieveGuideSources(stop, { destination: 'Milan', country: 'Italy', category: 'catering.restaurant' })).toEqual([])
})

it('does not present abstract facts as visible things to notice', async () => {
  const source = { title: article.title, url: article.fullurl, extract: 'The cathedral has stained glass windows. Construction took nearly six centuries.', license: 'CC BY-SA' }
  jest.mocked(fetchAiProvider).mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ explanation: 'A cathedral in Milan.', notice: ['Construction took nearly six centuries.', 'Look at the stained glass windows.'], source_ids: [0] }) } }] }) } as Response)
  expect((await explainJourneyStop(stop, 'What should I notice?', [source])).notice).toEqual(['Look at the stained glass windows.'])
})

it('returns the requested language while validating visible notices against English source wording', async () => {
  const source = { title: article.title, url: article.fullurl, extract: 'The cathedral has stained glass windows.', license: 'CC BY-SA' }
  jest.mocked(fetchAiProvider).mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ explanation: 'Shiko dritaret me xham me ngjyra.', notice: ['Look at the stained glass windows.'], localized_notice: ['Shiko dritaret me xham me ngjyra.'], source_ids: [0] }) } }] }) } as Response)
  expect((await explainJourneyStop(stop, 'Explain', [source], 'sq')).notice).toEqual(['Shiko dritaret me xham me ngjyra.'])
  expect((await explainJourneyStop(stop, 'Explain', [], 'de')).explanation).toContain('keine verlässliche Quelle')
})
