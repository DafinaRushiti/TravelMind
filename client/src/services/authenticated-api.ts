import type { Session } from '@supabase/supabase-js'
import { apiUrl } from '../lib/api'
import { localizedApiError } from '../lib/localized-api-error'

export class ApiRequestError extends Error {
  constructor(message: string, public readonly code?: string, public readonly details?: unknown) { super(message) }
}

export async function authenticatedRequest<T>(session: Session, path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    let message = 'The request could not be completed. Please try again.'
    let code: string | undefined
    let details: unknown
    try {
      const body = await response.json() as { error?: { message?: string; code?: string; details?: unknown } }
      if (body.error?.message) message = body.error.message
      code = body.error?.code
      details = body.error?.details
    } catch { /* Keep the safe fallback. */ }
    throw new ApiRequestError(localizedApiError(message, code), code, details)
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}
