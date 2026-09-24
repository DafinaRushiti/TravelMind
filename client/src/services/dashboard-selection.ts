import type { Trip } from './trips'

export function destinationDate(timezone: string, instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant)
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function chooseDashboardTrip(trips: Trip[], instant: Date): Trip | null {
  const candidates = trips.filter(trip => trip.status !== 'completed')
  const byDate = (a: Trip, b: Trip) => a.start_date.localeCompare(b.start_date) || a.id.localeCompare(b.id)
  const current = candidates.filter(trip => {
    const today = destinationDate(trip.destination_timezone, instant)
    return trip.start_date <= today && today <= trip.end_date
  }).sort(byDate)
  if (current[0]) return current[0]
  const future = candidates.filter(trip => trip.start_date > destinationDate(trip.destination_timezone, instant)).sort(byDate)
  if (future[0]) return future[0]
  return candidates.filter(trip => trip.status === 'draft').sort(byDate)[0] ?? null
}

export function tripPresentation(trip: Trip, instant: Date): 'today' | 'upcoming' | 'planning' {
  const today = destinationDate(trip.destination_timezone, instant)
  if (trip.start_date <= today && today <= trip.end_date) return 'today'
  return today < trip.start_date ? 'upcoming' : 'planning'
}
