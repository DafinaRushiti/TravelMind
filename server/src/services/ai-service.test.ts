import { askAiGuide, askAiGuideWithDiscovery } from './ai-service'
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
})
