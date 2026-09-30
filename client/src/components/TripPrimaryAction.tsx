import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from './ui/button'
import { tripRequest, type Trip } from '../services/trips'
import { destinationDate } from '../services/dashboard-selection'
import { tripWorkspace } from '../lib/presentation'
import { useUiCopy } from '../lib/ui-copy'

/** Uses the same cached itinerary and journey as the workspace to choose an honest entry action. */
export function TripPrimaryAction({ session, trip, dayId, className = '' }: { session: Session; trip: Trip; dayId?: string; className?: string }) {
  const text = useUiCopy()
  const itinerary = useQuery({ queryKey: ['itinerary', session.user.id, trip.id], queryFn: () => tripRequest<{ days: { id: string; date: string; items: { id: string }[] }[] }>(session, `/api/trips/${trip.id}/itinerary`), enabled: trip.status !== 'completed' && trip.status !== 'draft', retry: false })
  const today = destinationDate(trip.destination_timezone, new Date())
  const day = itinerary.data?.days?.find(value => value.id === dayId) ?? itinerary.data?.days?.find(value => value.date === today) ?? itinerary.data?.days?.find(value => value.items.length > 0) ?? itinerary.data?.days?.[0]
  const journey = useQuery({ queryKey: ['journey', session.user.id, trip.id, day?.id], queryFn: () => tripRequest<{ journey: { current_item_id: string | null } | null }>(session, `/api/trips/${trip.id}/days/${day!.id}/journey`), enabled: Boolean(day?.items.length), retry: false })
  const resumable = Boolean(journey.data?.journey?.current_item_id)
  const startToday = journey.isSuccess && !journey.data?.journey && (trip.status === 'active' || day?.date === today) && Boolean(day?.items.length)
  const checkingActive = trip.status === 'active' && (itinerary.isPending || (Boolean(day?.items.length) && journey.isPending))
  const unavailable = trip.status === 'active' && (itinerary.isError || journey.isError)
  const emptyActive = trip.status === 'active' && itinerary.isSuccess && !day?.items.length
  const label = trip.status === 'completed' ? 'Review trip' : resumable ? (trip.status === 'active' ? 'Continue journey' : 'Resume journey') : startToday ? (trip.status === 'active' ? 'Start journey' : 'Start today') : journey.data?.journey ? 'Review day' : emptyActive ? 'Edit plan' : unavailable ? 'Review trip' : 'Continue planning'
  const view = resumable || startToday || emptyActive || unavailable || trip.status === 'completed' || journey.data?.journey && !resumable ? 'plan' : 'guide'
  const href = tripWorkspace(trip.id, day?.id ?? dayId, view) + (resumable || startToday ? '&journey=start' : '')
  if (checkingActive) return <Button disabled className={`min-h-11 rounded-xl ${className}`}>{text('Checking journey...')}</Button>
  return <Button asChild className={`min-h-11 rounded-xl ${className}`}><Link to={href}>{text(label)} <span aria-hidden="true">→</span></Link></Button>
}
