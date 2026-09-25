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
