import type { Session } from '@supabase/supabase-js'
import { apiUrl } from '../lib/api'
import { localizedApiError } from '../lib/localized-api-error'

export type TripStatus = 'draft' | 'upcoming' | 'active' | 'completed'

export interface Trip {
  id: string; title: string; destination_name: string; destination_country: string | null;
  destination_timezone: string; start_date: string; end_date: string;
  status: TripStatus; revision: number;
}

export async function tripRequest<T>(session: Session, path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    let message = 'Could not complete the trip request. Please try again.'
    let code: string | undefined
    try {
      const body = await response.json() as { error?: { message?: string; code?: string } }
      if (body.error?.message) message = body.error.message
      code = body.error?.code
    } catch { /* Use the safe fallback above. */ }
    throw new Error(localizedApiError(message, code))
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}

export async function listAllTrips(session: Session): Promise<Trip[]> {
  const trips: Trip[] = []
  for (let page = 1; page <= 100; page++) {
    const result = await tripRequest<{ trips: Trip[]; hasMore: boolean }>(session, `/api/trips?page=${page}`)
    trips.push(...result.trips)
    if (!result.hasMore) return trips
  }
  throw new Error('Too many trips to load. Please try My Trips.')
}
