const retryableStatuses = new Set([502, 503, 504])

export async function fetchProvider(url: URL, options?: Pick<RequestInit, 'headers'>): Promise<Response> {
  const signal = AbortSignal.timeout(5000)
  const started = Date.now()
  const provider = url.hostname.replace(/[^a-z0-9.-]/gi, '')
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) throw signal.reason
    let response: Response
    try {
      response = await fetch(url, { ...options, signal })
    } catch (cause) {
      if (attempt === 1 || signal.aborted) {
        console.info(JSON.stringify({ event: 'provider_request', provider, outcome: 'network_error', attempts: attempt + 1, durationMs: Date.now() - started }))
        throw cause
      }
      continue
    }
    if (response.ok || !retryableStatuses.has(response.status) || attempt === 1) {
      console.info(JSON.stringify({ event: 'provider_request', provider, status: response.status, attempts: attempt + 1, durationMs: Date.now() - started }))
      return response
    }
  }
  throw new Error('Provider request exhausted its retry limit.')
}
