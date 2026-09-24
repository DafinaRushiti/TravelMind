export type ScheduledStop = { name: string; startTime: string; durationMinutes: number }
export type WalkingLeg = { distanceMeters: number; durationSeconds: number }
export type ScheduleReview = { status: 'feasible' | 'conflict' | 'unverified'; totalWalkingMeters: number | null; totalWalkingMinutes: number | null; conflicts: string[]; note: string }

function minutes(time: string) { const [hours, rest] = time.split(':').map(Number); return hours * 60 + rest }

export function reviewWalkingSchedule(stops: ScheduledStop[], route: { distanceMeters: number; durationSeconds: number; legs: WalkingLeg[] } | null): ScheduleReview {
  if (stops.length < 2) return { status: 'feasible', totalWalkingMeters: 0, totalWalkingMinutes: 0, conflicts: [], note: 'One stop has no between-stop walking leg. Opening hours are not verified.' }
  if (!route || route.legs.length !== stops.length - 1) return { status: 'unverified', totalWalkingMeters: null, totalWalkingMinutes: null, conflicts: [], note: 'Mapbox walking route is unavailable. Travel-time feasibility and opening hours are not verified.' }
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
