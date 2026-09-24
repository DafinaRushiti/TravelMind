import { askAiGuide } from './ai-service'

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
})
