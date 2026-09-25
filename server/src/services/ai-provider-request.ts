const endpoint = 'https://openrouter.ai/api/v1/chat/completions'

export async function fetchAiProvider(options: RequestInit): Promise<Response> {
  const started = Date.now()
  try {
    const response = await fetch(endpoint, options)
    console.info(JSON.stringify({ event: 'ai_provider_request', provider: 'openrouter.ai', status: response.status, durationMs: Date.now() - started }))
    return response
  } catch (cause) {
    console.info(JSON.stringify({ event: 'ai_provider_request', provider: 'openrouter.ai', outcome: 'network_error', durationMs: Date.now() - started }))
    throw cause
  }
}
