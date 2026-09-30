import { useState } from 'react'
import type { DayPlanPreview } from './NewTripDayPreview'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'
import { useUiCopy } from '../lib/ui-copy'
import { useLanguage } from '../lib/language'

export function validateEditableTripPlans(plans: DayPlanPreview[], trip: VerifiedTripPreview): string | null {
  const dates = new Set(trip.days.map(day => day.date))
  const ids = new Set<string>()
  for (const plan of plans) {
    if (!dates.has(plan.day_date)) return 'Choose a verified trip day.'
    let previousEnd = 360
    for (const item of [...plan.items].sort((a, b) => a.start_time.localeCompare(b.start_time))) {
      if (ids.has(item.place_id)) return 'A place can appear only once in this trip preview.'
      ids.add(item.place_id)
      const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(item.start_time)
      const start = match ? Number(match[1]) * 60 + Number(match[2]) : -1
      if (start < previousEnd || !Number.isInteger(item.duration_minutes) || item.duration_minutes < 15 || item.duration_minutes > 240 || start + item.duration_minutes > 1380) return 'Resolve overlapping or invalid visit times before review.'
      previousEnd = start + item.duration_minutes
    }
  }
  return null
}

export function TripItineraryEditor({ trip, plans, onChange }: { trip: VerifiedTripPreview; plans: DayPlanPreview[]; onChange: (plans: DayPlanPreview[]) => void }) {
  const text = useUiCopy()
  const { language } = useLanguage()
  const [selectedDate, setSelectedDate] = useState(trip.days[0]?.date ?? '')
  const activeDate = trip.days.some(day => day.date === selectedDate) ? selectedDate : trip.days[0]?.date
  function update(placeId: string, date: string | null, startTime?: string, duration?: number) {
    const source = plans.find(plan => plan.items.some(item => item.place_id === placeId))
    const item = source?.items.find(value => value.place_id === placeId)
    if (!source || !item) return
    const changesFixed = item.is_fixed && (date !== source.day_date || (startTime !== undefined && startTime !== item.start_time) || (duration !== undefined && duration !== item.duration_minutes))
    if (changesFixed && !window.confirm(language === 'en' ? `This is your reported fixed plan at ${item.start_time}. Choose OK to move or remove it from the fixed schedule; no booking is changed.` : `${text('Reported fixed plan change')} ${item.start_time}`)) return
    const remaining = plans.map(plan => ({ ...plan, items: plan.items.filter(value => value.place_id !== placeId), route: null, route_unavailable: false }))
    if (date) {
      const target = remaining.find(plan => plan.day_date === date)
      const edited = { ...item, start_time: startTime ?? item.start_time, duration_minutes: duration ?? item.duration_minutes, is_fixed: changesFixed ? false : item.is_fixed }
      if (target) target.items.push(edited)
      else remaining.push({ ...source, day_date: date, items: [edited], route: null, route_unavailable: false })
      if (date !== source.day_date) setSelectedDate(date)
    }
    onChange(remaining.filter(plan => plan.items.length).sort((a, b) => a.day_date.localeCompare(b.day_date)))
  }
  const issue = validateEditableTripPlans(plans, trip)
  const issueCopy = issue === 'Choose a verified trip day.' ? text('Choose a verified trip day.') : issue === 'A place can appear only once in this trip preview.' ? text('A place can appear only once in this trip preview.') : issue === 'Resolve overlapping or invalid visit times before review.' ? text('Resolve overlapping or invalid visit times before review.') : null
  return <section className="travelmind-reveal mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label={text('Editable trip itinerary')}>
    <h3 className="font-bold text-slate-950">{text('Trip itinerary preview')}</h3>
    <p className="mt-1 text-sm text-slate-600">{text('Edit day, time, and suggested duration before preparing the exact confirmation. Changes clear the earlier walking route.')}</p>
    <div className="mt-3 flex gap-2 overflow-x-auto pb-2" role="group" aria-label={text('Trip preview days')}>{trip.days.map(day => <Button key={day.date} type="button" size="sm" variant={activeDate === day.date ? 'secondary' : 'outline'} aria-pressed={activeDate === day.date} onClick={() => setSelectedDate(day.date)} className="shrink-0">{text('Day')} {day.day_number}</Button>)}</div>
    <div className="mt-2 space-y-3">{trip.days.filter(day => day.date === activeDate).map(day => {
      const items = plans.find(plan => plan.day_date === day.date)?.items ?? []
      return <div key={day.date} className="rounded-lg border border-slate-200 bg-slate-50 p-3"><h4 className="font-semibold text-slate-900">{text('Day')} {day.day_number} · {day.date}</h4>{items.length ? <ol className="mt-2 space-y-2">{[...items].sort((a, b) => a.start_time.localeCompare(b.start_time)).map(item => <li key={item.place_id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold text-slate-900">{item.name}</p><div className="mt-2 grid gap-2 sm:grid-cols-3"><label>{text('Day')}<select aria-label={`${item.name} day`} className="mt-1 min-h-11 w-full rounded-md border px-2" value={day.date} onChange={event => update(item.place_id, event.target.value)}>{trip.days.map(option => <option key={option.date} value={option.date}>{option.date}</option>)}</select></label><label>{text('Time')}<input aria-label={`${item.name} time`} type="time" className="mt-1 min-h-11 w-full rounded-md border px-2" value={item.start_time} onChange={event => update(item.place_id, day.date, event.target.value)} /></label><label>{text('Minutes')}<input aria-label={`${item.name} duration`} type="number" min={15} max={240} step={15} className="mt-1 min-h-11 w-full rounded-md border px-2" value={item.duration_minutes} onChange={event => update(item.place_id, day.date, item.start_time, Number(event.target.value))} /></label></div><Button type="button" size="sm" variant="ghost" className="mt-2" onClick={() => update(item.place_id, null)}>{text('Remove')} {item.name}</Button></li>)}</ol> : <p className="mt-1 text-sm text-slate-600">{text('No stops yet.')}</p>}</div>
    })}</div>
    {issue && <p role="alert" className="mt-3 text-sm text-red-700">{issueCopy ?? issue}</p>}
    <p className="mt-2 text-xs text-slate-600">{text('Places are re-verified on the server before review. Opening hours and travel-time feasibility are not yet checked.')}</p>
  </section>
}
