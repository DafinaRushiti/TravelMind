import { fetchAiProvider } from './ai-provider-request'

it('records OpenRouter status without logging prompt or authorization data', async () => {
  const prompt = 'private travel request'
  const secret = 'secret-provider-token'
  jest.spyOn(global, 'fetch').mockResolvedValueOnce({ status: 200 } as Response)
  const log = jest.spyOn(console, 'info').mockImplementation(() => undefined)
  await fetchAiProvider({ method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: prompt })
  expect(log).toHaveBeenCalledTimes(1)
  const entry = String(log.mock.calls[0][0])
  expect(JSON.parse(entry)).toMatchObject({ event: 'ai_provider_request', provider: 'openrouter.ai', status: 200 })
  expect(entry).not.toContain(prompt)
  expect(entry).not.toContain(secret)
  jest.restoreAllMocks()
})

it.each(['openai/gpt-5-nano', 'openai/gpt-5-mini'])('omits unsupported temperature for %s requests', async model => {
  const previousModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_MODEL = model
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ status: 200 } as Response)
  const log = jest.spyOn(console, 'info').mockImplementation(() => undefined)
  try {
    await fetchAiProvider({ method: 'POST', body: JSON.stringify({ model, messages: [], temperature: 0 }) })
    const options = fetchMock.mock.calls[0][1]
    expect(JSON.parse(String(options?.body))).toEqual({ model, messages: [] })
  } finally {
    if (previousModel === undefined) delete process.env.OPENROUTER_MODEL
    else process.env.OPENROUTER_MODEL = previousModel
    fetchMock.mockRestore()
    log.mockRestore()
  }
})

it('preserves temperature for GPT-4o-mini', async () => {
  const previousModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_MODEL = 'openai/gpt-4o-mini'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ status: 200 } as Response)
  const log = jest.spyOn(console, 'info').mockImplementation(() => undefined)
  try {
    await fetchAiProvider({ method: 'POST', body: JSON.stringify({ model: 'openai/gpt-4o-mini', temperature: 0.2 }) })
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ model: 'openai/gpt-4o-mini', temperature: 0.2 })
  } finally {
    if (previousModel === undefined) delete process.env.OPENROUTER_MODEL
    else process.env.OPENROUTER_MODEL = previousModel
    fetchMock.mockRestore()
    log.mockRestore()
  }
})
