import { originRequest } from './NewTripOriginPicker'
import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { MapRoute } from './MapboxMap'
import type { DiscoveryPlace } from './TripPlaceDiscovery'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'
import { useLanguage } from '../lib/language'

export type DayPlanPreview = { origin?: import('./NewTripOriginPicker').DraftOrigin | null; destination: VerifiedTripPreview['destination']; day_date: string; items: { place_id: string; name: string; address: string | null; latitude: number; longitude: number; start_time: string; duration_minutes: number; duration_is_suggestion: true; is_fixed?: boolean }[]; route: { geometry: MapRoute; distanceMeters: number; durationSeconds: number } | null; route_unavailable: boolean; max_walking_km?: number | null; max_leg_meters?: number | null; schedule_review?: { status: 'feasible' | 'unverified'; note: string }; reduced_for_walking?: boolean; provisional_schedule?: boolean; source?: 'manual'; saved: false }
export type DayPlanConstraints = { pace: 'relaxed' | 'balanced' | 'active' | 'full'; maxWalkingKm: number | null; maxLegMeters: number | null; foodStop: boolean; startTime: string; endTime: string }
export type DayPlanSettings = { preferences: string; constraints: DayPlanConstraints }

export function initialDayPlanSettings(interests: string[], pace: 'relaxed' | 'balanced' | 'packed' | null): DayPlanSettings {
  return { preferences: interests.join(', '), constraints: { pace: pace === 'packed' ? 'active' : pace ?? 'balanced', maxWalkingKm: null, maxLegMeters: null, foodStop: false, startTime: '08:00', endTime: '20:00' } }
}

export function reviseNewTripDayPreview(session: Session, trip: VerifiedTripPreview, current: DayPlanPreview, settings: DayPlanSettings, request: string) {
  return authenticatedRequest<{ preview: DayPlanPreview; changes: string[] }>(session, '/api/ai/new-trip/revise-day-preview', {
    method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name,
      destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date,
      day_date: current.day_date, place_ids: current.items.map(item => item.place_id), origin: originRequest(trip.origin), preferences: settings.preferences,
      constraints: settings.constraints, request,
      fixed_stops: current.items.filter(item => item.is_fixed).map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })),
      items: current.items.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) }),
  })
}

export function reviewNewTripDayPreview(session: Session, trip: VerifiedTripPreview, current: DayPlanPreview, settings: DayPlanSettings) {
  return authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/review-day-preview', { method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days.at(-1)!.date, origin: originRequest(trip.origin), day_date: current.day_date, place_ids: current.items.map(item => item.place_id), preferences: settings.preferences, constraints: { ...settings.constraints, maxWalkingKm: current.max_walking_km ?? settings.constraints.maxWalkingKm, maxLegMeters: current.max_leg_meters ?? settings.constraints.maxLegMeters }, request: 'Review the same stops and times with the confirmed starting place.', items: current.items.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })), fixed_stops: current.items.filter(item => item.is_fixed).map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) }) })
}

function minutes(value: string) { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute }
function time(value: number) { return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}` }

export function manualDayPlan(trip: VerifiedTripPreview, date: string, places: DiscoveryPlace[], constraints: DayPlanConstraints, fixedStops: { place_id: string; start_time: string; duration_minutes: number }[]): DayPlanPreview | null {
  const fixed = new Map(fixedStops.map(stop => [stop.place_id, stop]))
  const blocked = fixedStops.map(stop => ({ start: minutes(stop.start_time), end: minutes(stop.start_time) + stop.duration_minutes })).sort((a, b) => a.start - b.start)
  let next = Math.max(360, minutes(constraints.startTime))
  const items = places.map(place => {
    const commitment = fixed.get(place.id)
    let start = commitment ? minutes(commitment.start_time) : next
    if (commitment) next = Math.max(next, start + commitment.duration_minutes + 60)
    else {
      for (const interval of blocked) if (start < interval.end && start + 60 > interval.start) start = interval.end + 60
      next = start + 120
    }
    return { place_id: place.id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude,
      start_time: time(start), duration_minutes: commitment?.duration_minutes ?? 60, duration_is_suggestion: true as const, is_fixed: Boolean(commitment) }
  }).sort((a, b) => a.start_time.localeCompare(b.start_time))
  if (items.some(item => minutes(item.start_time) < minutes(constraints.startTime) || minutes(item.start_time) + item.duration_minutes > minutes(constraints.endTime))) return null
  return { destination: trip.destination, origin: trip.origin, day_date: date, items, route: null, route_unavailable: false,
    max_walking_km: constraints.maxWalkingKm, max_leg_meters: constraints.maxLegMeters, source: 'manual', saved: false }
}

export function NewTripDayPreview({ session, trip, places, selectedDate, onSelectDate, fixedStops = [], blocked = false, value, onChange, settings, onSettingsChange }: { session: Session; trip: VerifiedTripPreview; places: DiscoveryPlace[]; selectedDate: string | null; onSelectDate: (date: string) => void; fixedStops?: { day_date: string; place_id: string; start_time: string; duration_minutes: number }[]; blocked?: boolean; value: DayPlanPreview | null; onChange: (value: DayPlanPreview | null) => void; settings: DayPlanSettings; onSettingsChange: (settings: DayPlanSettings) => void }) {
  const { t } = useLanguage()
  const date = selectedDate && trip.days.some(day => day.date === selectedDate) ? selectedDate : trip.days[0].date
  const { preferences, constraints } = settings
  const [manualError, setManualError] = useState(false)
  const currentInput = JSON.stringify({ destination: trip.destination.id, date, preferences, constraints, fixedStops, placeIds: places.map(place => place.id) })
  const inputRef = useRef(currentInput)
  inputRef.current = currentInput
  const generate = useMutation({
    mutationFn: (_variables: { input: string }) => authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
      method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date, day_date: date, place_ids: places.map(place => place.id), origin: originRequest(trip.origin), preferences, constraints, fixed_stops: fixedStops.map(stop => ({ place_id: stop.place_id, start_time: stop.start_time, duration_minutes: stop.duration_minutes })) }),
    }),
    onSuccess: (result, variables) => { if (variables.input === inputRef.current) { onChange(result.preview) } },
  })
  function updateConstraints(next: DayPlanConstraints) { onSettingsChange({ ...settings, constraints: next }); onChange(null) }
  const hasFood = places.some(place => /catering|restaurant|cafe|food|dining/i.test(place.category))
  return <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Unsaved day plan preview">
    <h3 className="font-bold text-slate-950">{t('dayPreviewTitle')}</h3>
    <p className="mt-1 text-sm text-slate-600">{t('dayPreviewIntro')}</p>
    <label className="mt-3 block text-sm font-medium text-slate-800">{t('day')}<select aria-label={t('previewDay')} className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={date} onChange={event => { onSelectDate(event.target.value); onChange(null) }}>{trip.days.map(day => <option key={day.date} value={day.date}>{t('day')} {day.day_number} · {day.date}</option>)}</select></label>
    <label className="mt-3 block text-sm font-medium text-slate-800">{t('preferencesOptional')}<textarea aria-label="New trip planning preferences" className="mt-1 min-h-20 w-full rounded-md border border-slate-200 p-3" maxLength={500} value={preferences} onChange={event => { onSettingsChange({ ...settings, preferences: event.target.value }); onChange(null) }} placeholder={t('preferencesPlaceholder')} /></label>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">{t('pace')}<select aria-label="Day pace" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.pace} onChange={event => updateConstraints({ ...constraints, pace: event.target.value as DayPlanConstraints['pace'] })}><option value="relaxed">{t('relaxed')}</option><option value="balanced">{t('balanced')}</option><option value="active">{t('active')}</option><option value="full">{t('fullDay')}</option></select></label>
      <label className="flex items-center gap-2 self-end rounded-md border p-3 text-sm"><input type="checkbox" checked={constraints.foodStop} onChange={event => updateConstraints({ ...constraints, foodStop: event.target.checked })} />{t('includeFood')}</label>
      <label className="text-sm font-medium">{t('startTime')}<input aria-label="Day start time" type="time" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.startTime} onChange={event => updateConstraints({ ...constraints, startTime: event.target.value })} /></label>
      <label className="text-sm font-medium">{t('endTime')}<input aria-label="Day end time" type="time" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.endTime} onChange={event => updateConstraints({ ...constraints, endTime: event.target.value })} /></label>
      <label className="text-sm font-medium">{t('maxWalking')}<input aria-label="Maximum walking km" type="number" min="0.1" max="30" step="0.1" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.maxWalkingKm ?? ''} onChange={event => updateConstraints({ ...constraints, maxWalkingKm: event.target.value ? Number(event.target.value) : null })} /></label>
      <label className="text-sm font-medium">{t('maxLeg')}<input aria-label="Maximum between stops" type="number" min="1" max="10000" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.maxLegMeters ?? ''} onChange={event => updateConstraints({ ...constraints, maxLegMeters: event.target.value ? Number(event.target.value) : null })} /></label>
    </div>
    {constraints.foodStop && !hasFood && <p role="alert" className="mt-2 text-sm text-amber-900">{t('needFood')}</p>}
    {blocked && <p role="status" className="mt-2 text-sm text-amber-900">{t('resolveFixed')}</p>}
    <div className="mt-3 flex flex-wrap gap-2"><Button type="button" disabled={blocked || !places.length || (constraints.foodStop && !hasFood) || generate.isPending} onClick={() => { onChange(null); generate.mutate({ input: currentInput }) }}>{generate.isPending ? t('planningDay') : t('suggestDayPlan')}</Button><Button type="button" variant="outline" disabled={blocked || !places.length || (constraints.foodStop && !hasFood)} onClick={() => { const plan = manualDayPlan(trip, date, places, constraints, fixedStops); setManualError(!plan); onChange(plan) }}>{t('buildManualPlan')}</Button></div>
    {generate.isError && <p role="alert" className="mt-2 text-sm text-red-700">{generate.error.message} {t('selectedRemain')}</p>}
    {manualError && <p role="alert" className="mt-2 text-sm text-red-700">{t('manualTimeError')}</p>}
    {value?.source === 'manual' && <p role="status" className="mt-3 text-sm text-amber-900">{t('manualDraft')}</p>}
    {value && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-bold text-amber-950">{t('unsavedPreview')} · {value.day_date}</p><p className="mt-2 text-xs text-slate-700">{t('planningInputs')}: {t(constraints.pace === 'full' ? 'fullDay' : constraints.pace)} {t('paceWord')}, {constraints.startTime} {t('to')} {constraints.endTime}{preferences.trim() ? `, ${preferences.trim()}` : ''}. {t('suggestedVisits')}</p><ol className="mt-3 space-y-2">{value.items.map(item => <li key={item.place_id} className="rounded-lg bg-white p-3 text-sm"><strong>{item.start_time} · {item.name}</strong><p className="text-slate-600">{t('suggestedVisit')}: {item.duration_minutes} min{item.address ? ` · ${item.address}` : ''}</p></li>)}</ol>{value.route && <p className="mt-3 text-sm font-medium text-slate-800">{t('walkingRouteVia')}: {(value.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(value.route.durationSeconds / 60)} min</p>}{value.route_unavailable && <p className="mt-3 text-sm text-amber-900">{t('routeUnavailable')}</p>}{value.schedule_review && <p className="mt-2 text-sm text-slate-700">{value.schedule_review.note}</p>}<p className="mt-3 text-sm text-teal-900">{t('reviseInGuide')}</p><p className="mt-2 text-xs text-slate-600">{t('timesUnverified')}</p></div>}
  </section>
}
