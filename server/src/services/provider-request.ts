const retryableStatuses = new Set([502, 503, 504])

export async function fetchProvider(url: URL, options?: Pick<RequestInit, 'headers'>): Promise<Response> {
  const signal = AbortSignal.timeout(5000)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) throw signal.reason
    let response: Response
    try {
      response = await fetch(url, { ...options, signal })
    } catch (cause) {
      if (attempt === 1 || signal.aborted) throw cause
      continue
    }
    if (response.ok || !retryableStatuses.has(response.status) || attempt === 1) return response
  }
  throw new Error('Provider request exhausted its retry limit.')
}
