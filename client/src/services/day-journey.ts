import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from './authenticated-api'

export type DayJourney = { day_id: string; current_item_id: string | null; progress: Record<string, 'arrived' | 'visited' | 'skipped'>; revision: number; itinerary_revision: number }

export function useDayJourney(session: Session, tripId: string | undefined, dayId: string | undefined, tripRevision: number) {
  const client = useQueryClient()
  const key = ['journey', session.user.id, tripId, dayId]
  const path = `/api/trips/${tripId}/days/${dayId}/journey`
  const state = useQuery({ queryKey: key, queryFn: ({ signal }) => authenticatedRequest<{ journey: DayJourney | null; itineraryChanged: boolean }>(session, path, { signal }), enabled: Boolean(tripId && dayId), staleTime: 10000, retry: false })
  const journey = state.data?.journey
  const changed = Boolean(state.data?.itineraryChanged || journey && journey.itinerary_revision !== tripRevision)
  const action = useMutation({
    mutationFn: async (operation: 'start' | 'resume' | 'arrive' | 'visited' | 'skip' | 'next') => {
      if (!tripId || !dayId) throw new Error('Choose a trip day first.')
      async function send(name: string, current: DayJourney | null | undefined) {
        const result = await authenticatedRequest<{ journey: DayJourney }>(session, path, { method: 'POST', body: JSON.stringify({ action: name, item_id: current?.current_item_id ?? null, expected_revision: current?.revision ?? 0, expected_trip_revision: tripRevision }) })
        await client.cancelQueries({ queryKey: key })
        client.setQueryData(key, { journey: result.journey, itineraryChanged: false })
        return result.journey
      }
      // A retry after a saved completion must only advance, never mark the stop twice.
      const completed = journey?.current_item_id && ['visited', 'skipped'].includes(journey.progress[journey.current_item_id])
      const result = await send(completed && (operation === 'visited' || operation === 'skip') ? 'next' : operation, journey)
      if (!completed && (operation === 'visited' || operation === 'skip')) return send('next', result)
      return result
    },
    onError: () => { void client.invalidateQueries({ queryKey: key }); void client.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }) },
  })
  return { state, journey, changed, action }
}
