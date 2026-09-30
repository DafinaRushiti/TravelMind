import type { Session } from '@supabase/supabase-js'
import { apiUrl } from '../lib/api'
import { localizedApiError } from '../lib/localized-api-error'

export async function searchRequest<T>(session: Session, path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, { signal, headers: { Authorization: `Bearer ${session.access_token}` } })
  if (!response.ok) {
    let message = 'Search is unavailable. Try again shortly.'
    let code: string | undefined
    try {
      const body = await response.json() as { error?: { message?: string; code?: string } }
      if (body.error?.message) message = body.error.message
      code = body.error?.code
    } catch { /* Keep the safe fallback. */ }
    throw new Error(localizedApiError(message, code))
  }
  return response.json() as Promise<T>
}
