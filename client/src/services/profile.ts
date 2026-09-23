import type { Session } from '@supabase/supabase-js'
import { apiUrl } from '../lib/api'

interface Profile { id: string; full_name: string }

export async function loadProfile(session: Session, signal: AbortSignal) {
  const response = await fetch(`${apiUrl}/api/profile`, {
    headers: { Authorization: `Bearer ${session.access_token}` }, signal,
  })
  if (!response.ok) throw new Error('Could not load your profile. Check that the API is running and the profiles migration is deployed.')
  return response.json() as Promise<{ profile: Profile | null }>
}

export async function saveProfile(session: Session, fullName: string) {
  const response = await fetch(`${apiUrl}/api/profile`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ full_name: fullName }),
  })
  if (!response.ok) throw new Error('Could not save your profile. Check that the profiles migration is deployed.')
}
