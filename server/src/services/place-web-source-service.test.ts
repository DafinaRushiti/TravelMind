import { fetchAiProvider } from './ai-provider-request'
import { matchWebGuideSources, retrieveWebGuideSources } from './place-web-source-service'
jest.mock('./ai-provider-request')
const place = { title: 'Aurora', destination: 'Pristina', country: 'Kosovo', address: 'Mother Teresa Boulevard, Pristina, Kosovo', website: null, category: 'catering.restaurant' }
const listing = { title: 'AURORA Restaurant | Wolt | Pristina', url: 'https://wolt.com/en/xkx/pristina/restaurant/aurora', content: 'Aurora Restaurant is listed on Mother Teresa Boulevard in Prishtina, Kosovo. A local food venue.' }
const result = (...items: unknown[]) => ({ choices: [{ message: { content: 'Invented history must never be evidence.', annotations: items.map(item => ({ type: 'url_citation', url_citation: item })) } }] })
beforeEach(() => { jest.resetAllMocks(); process.env.OPENROUTER_API_KEY = 'test'; process.env.OPENROUTER_MODEL = 'test'; delete process.env.PLACE_GUIDE_WEB_SEARCH; delete process.env.PLACE_GUIDE_TRUSTED_DOMAINS })
it('uses citation excerpts with city aliases and labelled listing attribution', () => {
  const sources = matchWebGuideSources(result(listing), place)
  expect(sources).toHaveLength(1)
  expect(sources[0]).toMatchObject({ extract: listing.content, license: 'Business listing · wolt.com' })
})
it('rejects wrong city, similar venue name, fake authority, missing excerpts and unsafe URLs', () => {
  expect(matchWebGuideSources(result(
    { ...listing, title: 'Aurora | Reykjavik', content: 'Aurora is a restaurant in Reykjavik, Iceland. Local food venue.' },
    { ...listing, title: 'Aurora Fast Food | Pristina' },
    { ...listing, url: 'https://wolt.com.evil.example/aurora' },
    { ...listing, content: undefined },
    { ...listing, url: 'https://127.0.0.1/aurora' },
    { ...listing, url: 'https://user:password@wolt.com/aurora' },
    { ...listing, url: 'https://wolt.com:444/aurora' },
  ), place)).toEqual([])
})
it('accepts official matched venue and heritage sources without requiring coordinates', () => {
  expect(matchWebGuideSources(result({ ...listing, url: 'https://aurora.example/about' }), { ...place, website: 'https://www.aurora.example' })).toHaveLength(1)
  const mosque = { ...place, title: 'Sinan Pasha Mosque', destination: 'Prizren', category: 'religion', website: null }
  expect(matchWebGuideSources(result({ title: 'Sinan Pasha Mosque', url: 'https://culturalbridgepz.org/en/mosque/', content: 'Sinan Pasha Mosque in Prizren, Kosovo has a stone staircase and a dome with floral paintings.' }), mosque)).toHaveLength(1)
})
it('accepts a distinctive exact-name page in the right city, while rejecting ambiguous namesakes', () => {
  const marker = { ...place, title: 'Francesc Layret: la lluita contra la injustícia social', destination: 'Barcelona', category: 'tourism.sights' }
  const page = { title: 'Francesc Layret: la lluita contra la injusticia social / the fight against social injustice Historical Marker', url: 'https://www.hmdb.org/m.asp?m=216938', content: 'Francesc Layret: la lluita contra la injusticia social is a historical marker on Carrer de Balmes 26 in Barcelona, Spain.' }
  expect(matchWebGuideSources(result(page), marker)).toMatchObject([{ license: 'Place-matched web page · www.hmdb.org' }])
  expect(matchWebGuideSources(result({ ...page, content: page.content.replace('Barcelona', 'Madrid') }), marker)).toEqual([])
  expect(matchWebGuideSources(result({ ...page, title: 'Nearby markers in Barcelona' }), marker)).toEqual([])
  expect(matchWebGuideSources(result({ ...page, title: 'Aurora Restaurant | Barcelona', content: 'Aurora Restaurant in Barcelona serves local food.' }), { ...place, destination: 'Barcelona' })).toEqual([])
})
it('requires matching street details for a short name on an unreviewed page', () => {
  const page = { title: 'Aurora | Pristina', url: 'https://example.org/aurora', content: 'Aurora is on Mother Teresa Boulevard in Pristina, Kosovo. It is a local restaurant.' }
  expect(matchWebGuideSources(result(page), place)).toMatchObject([{ license: 'Place-matched web page · example.org' }])
  expect(matchWebGuideSources(result({ ...page, content: page.content.replace('Mother Teresa Boulevard', 'Another Street') }), place)).toEqual([])
})
it('matches exact New York stops whose saved addresses repeat the place name', () => {
  const cases = [
    { title: 'Temple Room', address: 'Temple Room, 5 Beekman Street, New York, NY 10000', excerpt: 'Temple Room at 5 Beekman Street in New York offers a dining room.' },
    { title: 'Starbucks', address: 'Starbucks, 38 Park Row, New York, NY 10038', excerpt: 'The Starbucks at 38 Park Row is a coffee shop.' },
    { title: 'Benjamin Franklin', address: 'Benjamin Franklin, 1 Pace Plaza, New York, NY 10038', excerpt: 'The Benjamin Franklin statue at 1 Pace Plaza in New York stands near the university.' },
  ]
  for (const item of cases) {
    const context = { ...place, title: item.title, destination: 'New York', address: item.address, category: item.title === 'Benjamin Franklin' ? 'tourism.sights' : 'catering.cafe' }
    const page = { title: item.title === 'Starbucks' ? item.title : `${item.title} | New York`, url: `https://example.org/${item.title.toLowerCase().replaceAll(' ', '-')}`, content: item.excerpt }
    expect(matchWebGuideSources(result(page), context)).toHaveLength(1)
    expect(matchWebGuideSources(result({ ...page, content: item.excerpt.replace(/\b(?:5 Beekman|38 Park|1 Pace)\b/, '99 Other') }), context)).toEqual([])
  }
})
it('accepts an alternate artwork title only with the saved name, city and street number', () => {
  const monument = { ...place, title: 'A les víctimes dels bombardeigs de 1938', destination: 'Barcelona', country: 'Spain', address: 'Gran Via de les Corts Catalanes, 595-599, 08007 Barcelona, Spain', category: 'tourism.sights' }
  const page = { title: 'Escultura Encaix - Barcelona', url: 'https://www.poblesdecatalunya.cat/element.php?e=16628', content: 'Escultura dedicada a les víctimes dels bombardeigs de 1938, situada a Gran Via de les Corts Catalanes, 595, Barcelona. Obra de Margarita Andreu.' }
  expect(matchWebGuideSources(result(page), monument)).toHaveLength(1)
  expect(matchWebGuideSources(result({ ...page, content: page.content.replace('595', '616') }), monument)).toEqual([])
  expect(matchWebGuideSources(result({ ...page, title: 'Cinema Coliseum - Barcelona' }), monument)).toEqual([])
  expect(matchWebGuideSources(result({ ...page, title: 'Remembering the 1938 bombing' }), monument)).toEqual([])
})
it('does not use general chain history as branch information without branch address evidence', () => {
  const source = { ...listing, url: 'https://aurora.example/history', content: 'Aurora is a restaurant chain in Pristina with branches in several cities. It was founded many years ago.' }
  expect(matchWebGuideSources(result(source), { ...place, website: 'https://aurora.example' })).toEqual([])
  expect(matchWebGuideSources(result({ ...source, content: source.content + ' The Mother Teresa Boulevard branch serves food.' }), { ...place, website: 'https://aurora.example' })).toHaveLength(1)
})
it('rejects an adjacent business that mentions a landmark in its title', () => {
  const gate = { ...place, title: 'Brandenburg Gate', destination: 'Berlin', country: 'Germany', category: 'tourism' }
  expect(matchWebGuideSources(result({ title: 'Berlin Tourist Info Centre at Brandenburg Gate', url: 'https://www.visitberlin.de/en/info-centre', content: 'The tourist information centre at Brandenburg Gate in Berlin sells tickets and provides brochures.' }), gate)).toEqual([])
})
it('coalesces repeat searches, caches matched sources and bounds provider search use', async () => {
  jest.mocked(fetchAiProvider).mockResolvedValue({ ok: true, json: async () => result(listing) } as Response)
  const input = { ...place, address: 'cache-test' }
  const [first, second] = await Promise.all([retrieveWebGuideSources(input), retrieveWebGuideSources(input)])
  expect(first).toEqual(second)
  expect(await retrieveWebGuideSources(input)).toHaveLength(1)
  expect(fetchAiProvider).toHaveBeenCalledTimes(1)
  const body = JSON.parse(String(jest.mocked(fetchAiProvider).mock.calls[0][0].body))
  expect(body).toMatchObject({ max_tool_calls: 1, tools: [{ parameters: { engine: 'exa', max_uses: 1, max_results: 10, max_total_results: 10 } }] })
  expect(JSON.parse(body.messages[1].content).searchQuery).toBe('"Aurora" Pristina cache-test')
})
it('searches with the actual street when the provider address starts with the venue name', async () => {
  jest.mocked(fetchAiProvider).mockResolvedValue({ ok: true, json: async () => result() } as Response)
  await retrieveWebGuideSources({ ...place, title: 'Temple Room', destination: 'New York', address: 'Temple Room, 5 Beekman Street, New York, NY 10000' })
  const body = JSON.parse(String(jest.mocked(fetchAiProvider).mock.calls[0][0].body))
  expect(JSON.parse(body.messages[1].content).searchQuery).toBe('"Temple Room" New York 5 Beekman Street')
})
it('keeps missing-source fallback on outage and can disable paid search', async () => {
  jest.mocked(fetchAiProvider).mockRejectedValue(new Error('Unavailable'))
  expect(await retrieveWebGuideSources({ ...place, address: 'outage-test' })).toEqual([])
  process.env.PLACE_GUIDE_WEB_SEARCH = 'false'
  expect(await retrieveWebGuideSources({ ...place, address: 'disabled-test' })).toEqual([])
  expect(fetchAiProvider).toHaveBeenCalledTimes(1)
})
