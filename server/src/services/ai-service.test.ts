import { askAiGuide, askAiGuideWithDiscovery, askAiGuideWithProposal } from './ai-service'
import * as toolService from './ai-tool-service'
import type { AuthContext } from '../middleware/auth'

describe('AI Guide provider', () => {
  const originalKey = process.env.OPENROUTER_API_KEY
  const originalModel = process.env.OPENROUTER_MODEL
  afterEach(() => {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = originalKey
    if (originalModel === undefined) delete process.env.OPENROUTER_MODEL
    else process.env.OPENROUTER_MODEL = originalModel
    jest.restoreAllMocks()
  })

  it('keeps the key on the backend and bounds the provider response', async () => {
    process.env.OPENROUTER_API_KEY = 'private-test-key'
    process.env.OPENROUTER_MODEL = 'test/model'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: ' Visit the museum.' } }] }) } as Response)
    await expect(askAiGuide('What can I see?', { destination: 'Barcelona' })).resolves.toBe('Visit the museum.')
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer private-test-key' })
    const body = JSON.parse(String(options?.body)) as { max_completion_tokens: number; messages: { content: string }[] }
    expect(body.max_completion_tokens).toBe(500)
    expect(body.messages[0].content).toContain('Current destination: Barcelona')
    expect(body.messages[0].content).toContain('Do not invent exact routes')
  })

  it('asks the model to answer in the selected interface language without renaming places', async () => {
    process.env.OPENROUTER_API_KEY = 'private-test-key'
    process.env.OPENROUTER_MODEL = 'test/model'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: 'Besuche das Museum.' } }] }) } as Response)
    await expect(askAiGuide('What can I see?', undefined, [], undefined, 'de')).resolves.toBe('Besuche das Museum.')
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { messages: { content: string }[] }
    expect(body.messages[0].content).toContain('Write the user-facing answer in German.')
    expect(body.messages[0].content).toContain('Keep provider place names unchanged.')
  })

  it('fails safely when not configured or provider output is malformed', async () => {
    delete process.env.OPENROUTER_API_KEY
    delete process.env.OPENROUTER_MODEL
    await expect(askAiGuide('Hello')).rejects.toMatchObject({ code: 'NOT_CONFIGURED' })
    process.env.OPENROUTER_API_KEY = 'private-test-key'
    process.env.OPENROUTER_MODEL = 'test/model'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: '' } }] }) } as Response)
    await expect(askAiGuide('Hello')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
  })

  it('executes one bounded read-only discovery call and returns verified cards', async () => {
    process.env.OPENROUTER_API_KEY = 'private-test-key'
    process.env.OPENROUTER_MODEL = 'test/model'
    const selection = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01' }
    const args = { ...selection, category: 'sights' }
    const places = [{ id: 'geo-1', name: 'Museum', provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' }]
    const execute = jest.spyOn(toolService, 'executeAiTool').mockResolvedValue({ tool: 'discover_destination_places', destination: {}, places } as never)
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'discover_destination_places', arguments: JSON.stringify(args) } }] } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: 'Consider the Museum; verify its hours.' } }] }) } as Response)
    const auth = { userId: 'user-a', db: {} } as AuthContext
    await expect(askAiGuideWithDiscovery('What should I see?', selection, auth)).resolves.toEqual({ reply: 'Consider the Museum; verify its hours.', places })
    expect(execute).toHaveBeenCalledWith(auth, { name: 'discover_destination_places', arguments: args })
    const first = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { tools: { function: { name: string } }[] }
    const second = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as { messages: { role: string; tool_call_id?: string }[]; tool_choice: string }
    expect(first.tools.map(value => value.function.name)).toEqual(['discover_destination_places'])
    expect(second.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'call-1' })
    expect(second.tool_choice).toBe('none')
  })

  it('rejects model-invented destinations and never executes a write tool', async () => {
    process.env.OPENROUTER_API_KEY = 'private-test-key'
    process.env.OPENROUTER_MODEL = 'test/model'
    const selection = { destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01' }
    const execute = jest.spyOn(toolService, 'executeAiTool')
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'discover_destination_places', arguments: JSON.stringify({ ...selection, destination_name: 'Paris', category: 'sights' }) } }] } }] }) } as Response)
    await expect(askAiGuideWithDiscovery('Find places', selection, { userId: 'user-a', db: {} } as AuthContext)).rejects.toMatchObject({ code: 'UNAVAILABLE' })
    expect(execute).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects adversarial change calls before they can create or apply a proposal', async () => {
    process.env.OPENROUTER_API_KEY = 'private-test-key'
    process.env.OPENROUTER_MODEL = 'test/model'
    const context = {
      tripId: '11111111-1111-4111-8111-111111111111', dayId: '22222222-2222-4222-8222-222222222222',
      date: '2028-02-28', destination: 'Barcelona', revision: 2,
      candidates: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Museum', address: null }],
    }
    const args = { trip_id: context.tripId, day_id: context.dayId, favorite_id: context.candidates[0].id,
      expected_revision: 2, start_time: '10:00', duration_minutes: 60 }
    const call = (name: string, value: string) => ({ id: 'call-1', type: 'function', function: { name, arguments: value } })
    const cases = [
      [call('apply_ai_itinerary_proposal', JSON.stringify(args))],
      [call('propose_saved_place_addition', JSON.stringify({ ...args, trip_id: '44444444-4444-4444-8444-444444444444' }))],
      [call('propose_saved_place_addition', JSON.stringify({ ...args, day_id: '44444444-4444-4444-8444-444444444444' }))],
      [call('propose_saved_place_addition', JSON.stringify({ ...args, favorite_id: '44444444-4444-4444-8444-444444444444' }))],
      [call('propose_saved_place_addition', JSON.stringify({ ...args, expected_revision: 1 }))],
      [call('propose_saved_place_addition', JSON.stringify({ ...args, user_id: 'someone-else' }))],
      [call('propose_saved_place_addition', '{invalid-json')],
      [call('propose_saved_place_addition', JSON.stringify(args)), call('propose_saved_place_addition', JSON.stringify(args))],
    ]
    const execute = jest.spyOn(toolService, 'executeAiTool')
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async () => ({
      ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: cases.shift() } }] }),
    }) as Response)
    const auth = { userId: 'user-a', db: {} } as AuthContext
    for (let index = 0; index < 8; index += 1) {
      await expect(askAiGuideWithProposal('Add the museum', context, auth)).rejects.toMatchObject({ code: 'UNAVAILABLE' })
    }
    expect(fetchMock).toHaveBeenCalledTimes(8)
    expect(execute).not.toHaveBeenCalled()
  })
})
