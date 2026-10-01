const endpoint = 'https://openrouter.ai/api/v1/chat/completions'

export async function fetchAiProvider(options: RequestInit): Promise<Response> {
  const started = Date.now()
  try {
    let request = options
    if (['openai/gpt-5-nano', 'openai/gpt-5-mini'].includes(process.env.OPENROUTER_MODEL ?? '') && typeof options.body === 'string') {
      const body = JSON.parse(options.body) as Record<string, unknown>
      delete body.temperature
      request = { ...options, body: JSON.stringify(body) }
    }
    const response = await fetch(endpoint, request)
    console.info(JSON.stringify({ event: 'ai_provider_request', provider: 'openrouter.ai', status: response.status, durationMs: Date.now() - started }))
    return response
  } catch (cause) {
    console.info(JSON.stringify({ event: 'ai_provider_request', provider: 'openrouter.ai', outcome: 'network_error', durationMs: Date.now() - started }))
    throw cause
  }
}
