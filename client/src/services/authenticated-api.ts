import type { Session } from '@supabase/supabase-js'
import { apiUrl } from '../lib/api'

export async function authenticatedRequest<T>(session: Session, path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    let message = 'The request could not be completed. Please try again.'
    try {
      const body = await response.json() as { error?: { message?: string } }
      if (body.error?.message) message = body.error.message
    } catch { /* Keep the safe fallback. */ }
    throw new Error(message)
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}
