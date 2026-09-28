/** Calendar dates use UTC for display so a trip day never shifts with the device timezone. */
export function displayDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export function dateRange(start: string, end: string) {
  return start === end ? displayDate(start) : `${displayDate(start)} – ${displayDate(end)}`
}

export function placeCategory(value: string | null | undefined) {
  if (!value) return 'Place'
  const labels: Record<string, string> = { catering: 'Food & drink', tourism: 'Sight', commercial: 'Shopping', accommodation: 'Stay', access: 'Place', no_access: 'Place' }
  const parts = value.split('.')
  const last = parts[parts.length - 1]
  return labels[last] ?? last.replace(/[_-]/g, ' ').replace(/^./, letter => letter.toUpperCase())
}

export function tripWorkspace(tripId: string, dayId?: string, view: 'guide' | 'plan' | 'map' = 'plan') {
  const query = new URLSearchParams({ trip: tripId, view })
  if (dayId) query.set('day', dayId)
  return `/ai-guide?${query}`
}
