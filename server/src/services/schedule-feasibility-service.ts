export type ScheduledStop = { name: string; startTime: string; durationMinutes: number }
export type WalkingLeg = { distanceMeters: number; durationSeconds: number }
export type ScheduleReview = { status: 'feasible' | 'conflict' | 'unverified'; totalWalkingMeters: number | null; totalWalkingMinutes: number | null; conflicts: string[]; note: string }

function minutes(time: string) { const [hours, rest] = time.split(':').map(Number); return hours * 60 + rest }

export function fitWalkingBetweenVisits<T extends { startTime: string; durationMinutes: number; placeId: string }>(
  stops: T[], route: { legs: WalkingLeg[] }, endTime: string, fixedPlaceIds: Set<string>, hasOrigin = false, returnToOrigin = false,
): T[] | null {
  if (route.legs.length !== Math.max(0, stops.length - 1) + (hasOrigin ? 1 : 0) + (returnToOrigin ? 1 : 0)) return null
  const adjusted: T[] = []
  for (const [index, stop] of stops.entries()) {
    const previous = adjusted[index - 1]
    const walkingMinutes = index ? Math.ceil(route.legs[index - 1 + (hasOrigin ? 1 : 0)].durationSeconds / 60) : 0
    const earliest = previous ? minutes(previous.startTime) + previous.durationMinutes + walkingMinutes : minutes(stop.startTime)
    const start = Math.max(minutes(stop.startTime), earliest)
    if ((fixedPlaceIds.has(stop.placeId) && start !== minutes(stop.startTime)) || start + stop.durationMinutes > minutes(endTime)) return null
    adjusted.push({ ...stop, startTime: `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}` })
  }
  return adjusted
}

export function reviewWalkingSchedule(stops: ScheduledStop[], route: { distanceMeters: number; durationSeconds: number; legs: WalkingLeg[] } | null, originName?: string, returnToOrigin = false, returnOriginName?: string): ScheduleReview {
  if (!originName && returnToOrigin && returnOriginName) {
    if (!route || route.legs.length !== stops.length || !stops.length) return { status: 'unverified', totalWalkingMeters: null, totalWalkingMinutes: null, conflicts: [], note: 'The remaining route including your return walk is unavailable.' }
    const review = reviewWalkingSchedule(stops, { ...route, legs: route.legs.slice(0, -1) })
    const last = stops[stops.length - 1]
    const arrival = minutes(last.startTime) + last.durationMinutes + Math.ceil(route.legs.at(-1)!.durationSeconds / 60)
    if (arrival >= 1440) { review.status = 'conflict'; review.conflicts.push('The return walk ends on the next day. Finish the last visit earlier.') }
    return { ...review, note: `${review.note} Return to ${returnOriginName} around ${String(Math.floor(arrival / 60)).padStart(2, '0')}:${String(arrival % 60).padStart(2, '0')}.` }
  }
  if (originName) {
    if (!route || route.legs.length !== stops.length + (returnToOrigin ? 1 : 0) || !stops.length) return { status: 'unverified', totalWalkingMeters: null, totalWalkingMinutes: null, conflicts: [], note: 'Walking from your confirmed starting place is unavailable. Travel time is not verified.' }
    const departure = minutes(stops[0].startTime) - Math.ceil(route.legs[0].durationSeconds / 60)
    const review = reviewWalkingSchedule(stops, { ...route, legs: route.legs.slice(1, returnToOrigin ? -1 : undefined) })
    if (departure < 0) { review.status = 'conflict'; review.conflicts.push('The walk from your starting place would need to begin on the previous day. Move the first visit later.') }
    const departureTime = `${String(Math.floor(Math.max(0, departure) / 60)).padStart(2, '0')}:${String(Math.max(0, departure) % 60).padStart(2, '0')}`
    const last = stops[stops.length - 1]
    const arrival = minutes(last.startTime) + last.durationMinutes + (returnToOrigin ? Math.ceil(route.legs[route.legs.length - 1].durationSeconds / 60) : 0)
    if (returnToOrigin && arrival >= 1440) { review.status = 'conflict'; review.conflicts.push('The return walk ends on the next day. Finish the last visit earlier.') }
    const returnNote = returnToOrigin ? ` Return to ${originName} around ${String(Math.floor(arrival / 60)).padStart(2, '0')}:${String(arrival % 60).padStart(2, '0')}.` : ''
    return { ...review, note: `Leave ${originName} by approximately ${departureTime} to reach the first visit.${returnNote} ${review.note}` }
  }
  if (stops.length < 2) return { status: 'feasible', totalWalkingMeters: route?.distanceMeters ?? 0, totalWalkingMinutes: route ? Math.ceil(route.durationSeconds / 60) : 0, conflicts: [], note: route ? 'Walking totals come from Mapbox. Opening hours and bookings are not verified.' : 'One stop has no between-stop walking leg. Opening hours are not verified.' }
  if (!route || route.legs.length !== stops.length + (returnToOrigin ? 1 : 0) - 1) return { status: 'unverified', totalWalkingMeters: null, totalWalkingMinutes: null, conflicts: [], note: 'Mapbox walking route is unavailable. Travel-time feasibility and opening hours are not verified.' }
  const conflicts: string[] = []
  for (let index = 0; index < stops.length - 1; index += 1) {
    const from = stops[index]
    const to = stops[index + 1]
    const walkMinutes = Math.ceil(route.legs[index].durationSeconds / 60)
    const available = minutes(to.startTime) - minutes(from.startTime) - from.durationMinutes
    if (available < walkMinutes) conflicts.push(`${from.name} to ${to.name}: ${walkMinutes} min walking via Mapbox, ${Math.max(0, available)} min allowed between visits.`)
  }
  return { status: conflicts.length ? 'conflict' : 'feasible', totalWalkingMeters: route.distanceMeters, totalWalkingMinutes: Math.ceil(route.durationSeconds / 60), conflicts, note: 'Walking times and distances come from Mapbox. Visit durations are suggestions; opening hours and bookings are not verified.' }
}
