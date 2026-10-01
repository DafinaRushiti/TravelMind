import { originRequest } from '../components/NewTripOriginPicker'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from '../components/TripDestinationPreview'
import type { DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { initialDayPlanSettings, type DayPlanPreview, type DayPlanSettings } from '../components/NewTripDayPreview'

export type AutomaticFixedStop = { day_date: string; place_id: string; start_time: string; duration_minutes: number }

export async function buildAutomaticTripPlan(session: Session, trip: VerifiedTripPreview, interests: string[], pace: 'relaxed' | 'balanced' | 'packed' | null, fixedStops: AutomaticFixedStop[] = [], excludedPlaceIds: string[] = [], targetStopsPerDay?: number, requiredStops: { day_date: string; place_id: string }[] = [], daySettings: Record<string, DayPlanSettings> = {}, maxWalkingKm = 4): Promise<{ places: DiscoveryPlace[]; plans: DayPlanPreview[]; availability_notice?: string; balance_notice?: string }> {
  const selection = { destination_id: trip.destination.id, destination_name: trip.destination.name,
    destination_country: trip.destination.country, start_date: trip.days[0].date,
    end_date: trip.days[trip.days.length - 1].date }
  const choice = await authenticatedRequest<{ places: DiscoveryPlace[]; alternates?: DiscoveryPlace[]; days: { date: string; place_ids: string[] }[]; availability_notice?: string }>(session, '/api/ai/new-trip/select-places', {
    method: 'POST', body: JSON.stringify({ ...selection, origin: originRequest(trip.origin), interests, pace, max_walking_km: Math.min(maxWalkingKm, ...Object.values(daySettings).map(settings => settings.constraints.maxWalkingKm ?? maxWalkingKm)), fixed_stops: fixedStops, excluded_place_ids: excludedPlaceIds, ...(targetStopsPerDay ? { target_stops_per_day: targetStopsPerDay } : {}), ...(requiredStops.length ? { required_stops: requiredStops } : {}) }),
  })
  const availablePlaces = [...choice.places, ...(choice.alternates ?? [])]
  const settings = initialDayPlanSettings(interests, pace)
  const plans: DayPlanPreview[] = []
  async function previewDay(date: string, placeIds: string[], allowFewer: boolean, allowWalkingReview: boolean) {
    const places = placeIds.map(id => availablePlaces.find(place => place.id === id)).filter((place): place is DiscoveryPlace => Boolean(place))
    const requested = daySettings[date] ?? settings
    const constraints = { ...requested.constraints, maxWalkingKm: requested.constraints.maxWalkingKm ?? maxWalkingKm }
    const meals = places.filter(place => place.category?.startsWith('catering.restaurant'))
    const coffee = places.find(place => place.category?.startsWith('catering.cafe'))
    const mealPreferences = meals.length === 2 && coffee ? `Breakfast at ${meals[0].name} near the start of the day; dinner at ${meals[1].name} near the end; coffee at ${coffee.name}. Follow any explicit user times in the preferences and preserve fixed plans.` : ''
    const result = await authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
      method: 'POST', body: JSON.stringify({ ...selection, day_date: date, place_ids: places.map(place => place.id),
        origin: originRequest(trip.origin), allow_walking_review: allowWalkingReview, allow_fewer: allowFewer, time_preferences: requested.preferences.slice(0, 500), preferences: [requested.preferences, mealPreferences].filter(Boolean).join(' ').slice(0, 500), constraints, fixed_stops: fixedStops.filter(stop => stop.day_date === date).map(({ place_id, start_time, duration_minutes }) => ({ place_id, start_time, duration_minutes })) }),
    })
    return result.preview
  }
  for (const day of choice.days) {
    if (!day.place_ids.some(id => choice.places.some(place => place.id === id))) break
    plans.push(await previewDay(day.date, day.place_ids, targetStopsPerDay === undefined, true))
  }
  if (!plans.length && !choice.availability_notice) throw new Error('The day plan could not be built. Try Choose with me.')
  let balanceNotice: string | undefined
  const spread = () => Math.max(...plans.map(plan => plan.items.length)) - Math.min(...plans.map(plan => plan.items.length))
  const routeVerified = (plan: DayPlanPreview) => {
    const limit = daySettings[plan.day_date]?.constraints.maxWalkingKm ?? maxWalkingKm
    return plan.schedule_review?.status === 'feasible' && !plan.route_unavailable
      && (plan.items.length <= 1 && !trip.origin || Boolean(plan.route && plan.route.distanceMeters <= limit * 1000))
  }
  const workload = (plan: DayPlanPreview) => plan.items.reduce((minutes, item) => minutes + item.duration_minutes, 0) + (plan.route?.durationSeconds ?? 0) / 60
  const matches = (plan: DayPlanPreview, ids: string[]) => plan.items.length === ids.length && ids.every(id => plan.items.some(item => item.place_id === id))
  if (targetStopsPerDay === undefined && availablePlaces.length > plans.reduce((count, plan) => count + plan.items.length, 0)) {
    const used = new Set(plans.flatMap(plan => plan.items.map(item => item.place_id)))
    for (let index = 0; index < plans.length; index++) {
      const current = plans[index]
      if (current.items.length >= 8 || !routeVerified(current)) continue
      const center = current.items.reduce((point, item) => ({ latitude: point.latitude + item.latitude / current.items.length, longitude: point.longitude + item.longitude / current.items.length }), { latitude: 0, longitude: 0 })
      const nearby = availablePlaces.filter(place => !used.has(place.id) && !place.category?.startsWith('catering.'))
        .sort((a, b) => Math.hypot(a.latitude - center.latitude, a.longitude - center.longitude) - Math.hypot(b.latitude - center.latitude, b.longitude - center.longitude))
      const missing = Math.min(8 - current.items.length, nearby.length)
      const sizes = [...new Set([missing, Math.ceil(missing / 2), 1])].filter(size => size > 0)
      for (const size of sizes) {
        const ids = [...current.items.map(item => item.place_id), ...nearby.slice(0, size).map(place => place.id)]
        try {
          const next = await previewDay(current.day_date, ids, false, false)
          if (!matches(next, ids) || !routeVerified(next)) continue
          plans[index] = next
          nearby.slice(0, size).forEach(place => used.add(place.id))
          break
        } catch { /* Keep the original verified day if more visits cannot be scheduled and routed. */ }
      }
    }
  }
  if (targetStopsPerDay === undefined && plans.length > 1 && spread() > 1) {
    const reserved = new Set([...fixedStops, ...requiredStops].map(stop => stop.place_id))
    let attempts = 0
    while (spread() > 1 && attempts < 3) {
      const donorIndex = plans.reduce((index, plan, current) => plan.items.length > plans[index].items.length ? current : index, 0)
      const receiverIndex = plans.reduce((index, plan, current) => plan.items.length < plans[index].items.length ? current : index, 0)
      const donor = plans[donorIndex], receiver = plans[receiverIndex]
      if (!routeVerified(donor) || !routeVerified(receiver)) {
        balanceNotice = 'The days remain uneven because walking routes or visit times could not be verified for every day. Review them in Plan before changing stops.'
        break
      }
      const center = receiver.items.reduce((point, item) => ({ latitude: point.latitude + item.latitude / receiver.items.length, longitude: point.longitude + item.longitude / receiver.items.length }), { latitude: 0, longitude: 0 })
      const movable = donor.items.filter(item => !item.is_fixed && !reserved.has(item.place_id) && !choice.places.find(place => place.id === item.place_id)?.category?.startsWith('catering.'))
        .sort((a, b) => Math.hypot(a.latitude - center.latitude, a.longitude - center.longitude) - Math.hypot(b.latitude - center.latitude, b.longitude - center.longitude))
      if (!movable.length) {
        balanceNotice = 'The days remain uneven because there are no flexible non-meal stops to move while keeping fixed visits and meal stops on their days.'
        break
      }
      const maximumMove = Math.min(Math.floor((donor.items.length - receiver.items.length) / 2), movable.length)
      const groups = [movable.slice(0, maximumMove), ...(maximumMove > 1 && movable.length > maximumMove ? [movable.slice(1, maximumMove + 1)] : []), ...(maximumMove > 1 ? [movable.slice(0, 1)] : [])]
      let accepted = false
      for (const group of groups) {
        if (attempts >= 3) break
        attempts++
        const moved = new Set(group.map(item => item.place_id))
        const donorIds = donor.items.filter(item => !moved.has(item.place_id)).map(item => item.place_id)
        const receiverIds = [...receiver.items.map(item => item.place_id), ...moved]
        try {
          const nextReceiver = await previewDay(receiver.day_date, receiverIds, false, false)
          if (!matches(nextReceiver, receiverIds) || !routeVerified(nextReceiver)) continue
          const nextDonor = await previewDay(donor.day_date, donorIds, false, false)
          if (!matches(nextDonor, donorIds) || !routeVerified(nextDonor)) continue
          if (Math.abs(workload(nextReceiver) - workload(nextDonor)) > Math.abs(workload(receiver) - workload(donor))) continue
          plans[receiverIndex] = nextReceiver; plans[donorIndex] = nextDonor
          accepted = true
          balanceNotice = 'I moved flexible stops between days and rechecked their visit times and walking routes.'
          break
        } catch { /* Keep the original verified days when a new schedule or route cannot be checked. */ }
      }
      if (!accepted) {
        balanceNotice = 'The days remain uneven because a more balanced schedule could not be verified within your visit-time and walking limits. Fixed visits stayed on their days.'
        break
      }
    }
    if (spread() > 1 && balanceNotice?.startsWith('I moved')) balanceNotice = 'I moved some flexible stops after checking their routes and times. The remaining days are uneven because no further transfer has been verified; review them in Plan.'
  }
  const selected = plans.flatMap(plan => plan.items.map(item => availablePlaces.find(place => place.id === item.place_id)).filter((place): place is DiscoveryPlace => Boolean(place)))
  return { places: selected, plans, availability_notice: choice.availability_notice, balance_notice: balanceNotice }
}
