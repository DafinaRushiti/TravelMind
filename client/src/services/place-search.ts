import type { Session } from '@supabase/supabase-js'
import { apiUrl } from '../lib/api'

export async function searchRequest<T>(session: Session, path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, { signal, headers: { Authorization: `Bearer ${session.access_token}` } })
  if (!response.ok) {
    let message = 'Search is unavailable. Try again shortly.'
    try {
      const body = await response.json() as { error?: { message?: string } }
      if (body.error?.message) message = body.error.message
    } catch { /* Keep the safe fallback. */ }
    throw new Error(message)
  }
  return response.json() as Promise<T>
}
