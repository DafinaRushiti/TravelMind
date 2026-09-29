import { originRequest } from '../components/NewTripOriginPicker'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from '../components/TripDestinationPreview'
import type { DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { initialDayPlanSettings, type DayPlanPreview, type DayPlanSettings } from '../components/NewTripDayPreview'

export type AutomaticFixedStop = { day_date: string; place_id: string; start_time: string; duration_minutes: number }

export async function buildAutomaticTripPlan(session: Session, trip: VerifiedTripPreview, interests: string[], pace: 'relaxed' | 'balanced' | 'packed' | null, fixedStops: AutomaticFixedStop[] = [], excludedPlaceIds: string[] = [], targetStopsPerDay?: number, requiredStops: { day_date: string; place_id: string }[] = [], daySettings: Record<string, DayPlanSettings> = {}, maxWalkingKm = 4): Promise<{ places: DiscoveryPlace[]; plans: DayPlanPreview[]; availability_notice?: string }> {
  const selection = { destination_id: trip.destination.id, destination_name: trip.destination.name,
    destination_country: trip.destination.country, start_date: trip.days[0].date,
    end_date: trip.days[trip.days.length - 1].date }
  const choice = await authenticatedRequest<{ places: DiscoveryPlace[]; days: { date: string; place_ids: string[] }[]; availability_notice?: string }>(session, '/api/ai/new-trip/select-places', {
    method: 'POST', body: JSON.stringify({ ...selection, origin: originRequest(trip.origin), interests, pace, max_walking_km: Math.min(maxWalkingKm, ...Object.values(daySettings).map(settings => settings.constraints.maxWalkingKm ?? maxWalkingKm)), fixed_stops: fixedStops, excluded_place_ids: excludedPlaceIds, ...(targetStopsPerDay ? { target_stops_per_day: targetStopsPerDay } : {}), ...(requiredStops.length ? { required_stops: requiredStops } : {}) }),
  })
  const settings = initialDayPlanSettings(interests, pace)
  if ((targetStopsPerDay ?? 8) >= 5) settings.constraints.pace = 'full'
  else if (targetStopsPerDay === 4) settings.constraints.pace = 'active'
  else if (targetStopsPerDay === 3) settings.constraints.pace = 'balanced'
  const plans: DayPlanPreview[] = []
  const selected: DiscoveryPlace[] = []
  for (const day of choice.days) {
    const places = day.place_ids.map(id => choice.places.find(place => place.id === id)).filter((place): place is DiscoveryPlace => Boolean(place))
    if (!places.length) break
    const requested = daySettings[day.date] ?? settings
    const constraints = { ...requested.constraints, maxWalkingKm: requested.constraints.maxWalkingKm ?? maxWalkingKm, pace: (targetStopsPerDay ?? 8) >= 5 ? 'full' as const : requested.constraints.pace }
    const meals = places.filter(place => place.category?.startsWith('catering.restaurant'))
    const coffee = places.find(place => place.category?.startsWith('catering.cafe'))
    const mealPreferences = meals.length === 2 && coffee ? `Breakfast at ${meals[0].name} near the start of the day; dinner at ${meals[1].name} near the end; coffee at ${coffee.name}. Follow any explicit user times in the preferences and preserve fixed plans.` : ''
    const result = await authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
      method: 'POST', body: JSON.stringify({ ...selection, day_date: day.date, place_ids: places.map(place => place.id),
        origin: originRequest(trip.origin), allow_walking_review: true, allow_fewer: targetStopsPerDay === undefined, time_preferences: requested.preferences.slice(0, 500), preferences: [requested.preferences, mealPreferences].filter(Boolean).join(' ').slice(0, 500), constraints, fixed_stops: fixedStops.filter(stop => stop.day_date === day.date).map(({ place_id, start_time, duration_minutes }) => ({ place_id, start_time, duration_minutes })) }),
    })
    selected.push(...places.filter(place => result.preview.items.some(item => item.place_id === place.id)))
    plans.push(result.preview)
  }
  if (!plans.length && !choice.availability_notice) throw new Error('The day plan could not be built. Try Choose with me.')
  return { places: selected, plans, availability_notice: choice.availability_notice }
}
