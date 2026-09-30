import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { displayDate } from '../lib/presentation'
import { PlacePhoto } from './PlacePhoto'
import { useUiCopy } from '../lib/ui-copy'
import { useLanguage } from '../lib/language'
type OverviewStop = { id: string; title: string; external_place_id: string | null; place_latitude: number | null; place_longitude: number | null }
export type OverviewDay = { id: string; date: string; day_number: number; items: OverviewStop[] }
function DayCard({ session, tripId, revision, day, selected, onSelect }: { session: Session; tripId: string; revision: number; day: OverviewDay; selected: boolean; onSelect: () => void }) {
 const text = useUiCopy()
 const { language } = useLanguage()
 const mapped = day.items.filter(stop => typeof stop.place_latitude === 'number' && typeof stop.place_longitude === 'number')
 const walking = useQuery({ queryKey: ['walking-route', session.user.id, tripId, day.id, revision], queryFn: ({ signal }) => authenticatedRequest<{ route: { distanceMeters: number; durationSeconds: number } | null; origin?: { name: string; return_to_origin?: boolean } | null }>(session, `/api/trips/${tripId}/days/${day.id}/route`, { signal }), enabled: mapped.length > 0, retry: false })
 return <article aria-label={`${text('Day')} ${day.day_number} ${text('Overview')}`} className={`min-w-0 rounded-xl border p-2.5 ${selected ? 'border-teal-500 bg-teal-50/50' : 'border-slate-200 bg-white'}`}>
  <button type="button" aria-label={`${text('Open day')} ${day.day_number}`} aria-current={selected ? 'true' : undefined} onClick={onSelect} className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2">
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><div className="flex min-w-0 items-center gap-2"><h3 className="shrink-0 rounded-md bg-teal-700 px-2 py-1 text-xs font-semibold text-white">{text('Day')} {day.day_number}</h3><p className="text-xs font-medium text-slate-700">{displayDate(day.date)}</p></div><p className="text-xs text-slate-600">{day.items.length} {text(day.items.length === 1 ? 'stop' : 'stops')}</p></div>
  {mapped.length > 0 ? walking.isPending ? <p role="status" className="text-xs text-slate-600">{text('Checking walking distance...')}</p> : walking.isError ? <p className="text-xs text-amber-900">{text('Walking route unavailable')}</p> : walking.data?.route ? <p className="text-xs text-teal-800">{(walking.data.route.distanceMeters / 1000).toFixed(1)} km / {Math.round(walking.data.route.durationSeconds / 60)} {text('min walking via Mapbox')}</p> : <p className="text-xs text-slate-600">{text('Not enough mapped places for a walking route.')}</p> : <p className="text-xs text-slate-600">{text(day.items.length ? 'These stops have no mapped walking route.' : 'No stops planned yet.')}</p>}
  {walking.data?.origin && <p className="mt-1 text-xs text-slate-600" >{text('Includes')} {walking.data.origin.name}{walking.data.origin.return_to_origin ? ` ${text('and return walk')}` : ''}.</p>}
  {mapped.length > 0 && mapped.length < day.items.length && <p className="mt-1 text-xs text-amber-900">{text('Partial route: stops without coordinates are excluded.')}</p>}
  {day.items.length > 0 && <div className="mt-2 flex gap-1.5 overflow-hidden" aria-label={`${text('Day')} ${day.day_number} photo strip`}>{day.items.slice(0, 4).map(stop => <div key={stop.id} className="w-10 shrink-0">{stop.external_place_id ? <PlacePhoto session={session} placeId={stop.external_place_id} name={stop.title} variant="thumbnail" className="size-10 rounded-md" /> : <span className="grid size-10 place-items-center rounded-md bg-teal-50 text-[10px] text-teal-800" aria-label={`${text('Photo unavailable for')} ${stop.title}`}>{text('No photo')}</span>}</div>)}{day.items.length > 4 && <span className="grid size-10 shrink-0 place-items-center rounded-md bg-slate-100 text-xs font-semibold text-slate-600" aria-label={`${day.items.length - 4} ${text('more stops')}`}>+{day.items.length - 4}</span>}</div>}
  </button>
  {walking.isError && <button type="button" className="mt-1 min-h-8 text-xs text-amber-900 underline" aria-label={language === 'en' ? `Retry day ${day.day_number} route` : `${text('Retry day')} ${day.day_number}: ${text('Retry route')}`} onClick={() => void walking.refetch()}>{text('Retry route')}</button>}
  {day.items.some(stop => stop.external_place_id) && <details className="mt-1 text-xs text-slate-500"><summary className="cursor-pointer">{text('Photo credits')}</summary><p>{text('Travel inspiration photos; not verified as the exact venues.')}</p>{day.items.slice(0, 4).filter(stop => stop.external_place_id).map(stop => <PlacePhoto key={stop.id} session={session} placeId={stop.external_place_id!} name={stop.title} variant="credits" />)}</details>}

 </article>
}
export function TripOverview({ session, tripId, revision, days, selectedDayId, onSelectDay }: { session: Session; tripId: string; revision: number; days: OverviewDay[]; selectedDayId?: string; onSelectDay: (id: string) => void }) {
 const text = useUiCopy()
 return <section aria-label={text('Trip overview')} className="space-y-3"><div><h2 className="text-xl font-bold">{text('Trip overview')}</h2><p className="text-sm text-slate-600">{days.length} {text('days')} / {days.reduce((count, day) => count + day.items.length, 0)} {text('stops')}. {text('Walking totals come from Mapbox.')}</p></div><div className="space-y-2">{days.map(day => <DayCard key={day.id} session={session} tripId={tripId} revision={revision} day={day} selected={selectedDayId === day.id} onSelect={() => onSelectDay(day.id)} />)}</div></section>
}
