import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { TripPrimaryAction } from '../components/TripPrimaryAction'
import { dateRange } from '../lib/presentation'
import { Input } from '../components/ui/input'
import { PlacePhoto } from '../components/PlacePhoto'
import { TripDestinationPreview, type VerifiedTripPreview } from '../components/TripDestinationPreview'
import { listAllTrips, tripRequest, type Trip, type TripStatus } from '../services/trips'
import { useUiCopy } from '../lib/ui-copy'

interface TripFields {
  title: string; destination_name: string; destination_country: string;
  destination_timezone: string; start_date: string; end_date: string; status: TripStatus;
}
const emptyFields: TripFields = { title: '', destination_name: '', destination_country: '', destination_timezone: '', start_date: '', end_date: '', status: 'draft' }

export function TripsPage({ session }: { session: Session }) {
  const text = useUiCopy()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Trip | null>(null)
  const [fields, setFields] = useState<TripFields>(emptyFields)
  const [verified, setVerified] = useState<{ searchName: string; start: string; end: string; preview: VerifiedTripPreview } | null>(null)
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')
  const [filter, setFilter] = useState<'all' | TripStatus>('all')
  const [search, setSearch] = useState('')
  const formSection = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!formOpen) return
    formSection.current?.scrollIntoView?.({ block: 'start' })
    formSection.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
  }, [formOpen, editing?.id])
  const verifiedCurrent = verified && verified.searchName === fields.destination_name && verified.start === fields.start_date && verified.end === fields.end_date ? verified : null
  const list = useQuery({
    queryKey: ['trips', session.user.id, 'all'],
    queryFn: () => listAllTrips(session),
  })
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        title: fields.title.trim(), destination_name: fields.destination_name.trim(),
        destination_country: fields.destination_country.trim() || null,
        destination_timezone: fields.destination_timezone.trim(), start_date: fields.start_date, end_date: fields.end_date,
      }
      if (editing) return tripRequest<{ trip: Trip }>(session, `/api/trips/${editing.id}`, {
        method: 'PUT', body: JSON.stringify({ ...body, status: fields.status, expected_revision: editing.revision }),
      })
      if (!verifiedCurrent) throw new Error(text('Choose and verify a city before creating the trip.'))
      return tripRequest<{ trip: Trip }>(session, '/api/trips/verified', { method: 'POST', body: JSON.stringify({
        title: fields.title.trim(), destination_id: verifiedCurrent.preview.destination.id,
        destination_name: verifiedCurrent.preview.destination.name, destination_country: verifiedCurrent.preview.destination.country,
        start_date: fields.start_date, end_date: fields.end_date,
      }) })
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }); setFormOpen(false); setEditing(null); setFields(emptyFields); setVerified(null); setPage(1) },
  })
  const remove = useMutation({
    mutationFn: (trip: Trip) => tripRequest<void>(session, `/api/trips/${trip.id}`, {
      method: 'DELETE', body: JSON.stringify({ expected_revision: trip.revision }),
    }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }) },
  })

  function beginCreate() { setEditing(null); setFields(emptyFields); setVerified(null); setFormError(''); setActionError(''); setFormOpen(true) }
  function beginEdit(trip: Trip) {
    setEditing(trip)
    setFields({ title: trip.title, destination_name: trip.destination_name, destination_country: trip.destination_country ?? '', destination_timezone: trip.destination_timezone, start_date: trip.start_date, end_date: trip.end_date, status: trip.status })
    setVerified(null)
    setFormError(''); setActionError(''); setFormOpen(true)
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (fields.end_date < fields.start_date) { setFormError(text('End date must be on or after start date.')); return }
    if (!editing && !verifiedCurrent) { setFormError(text('Choose and verify a city before creating the trip.')); return }
    try { await save.mutateAsync() } catch (cause) { setFormError(cause instanceof Error ? cause.message : text('Could not save trip.')) }
  }
  async function removeTrip(trip: Trip) {
    if (!window.confirm(`${text('Delete this trip and its itinerary? This cannot be undone.')}\n${trip.title}`)) return
    setActionError('')
    try { await remove.mutateAsync(trip) } catch (cause) { setActionError(cause instanceof Error ? cause.message : text('Could not delete trip.')) }
  }
  const matching = (list.data ?? []).filter(trip => (filter === 'all' || trip.status === filter) && `${trip.title} ${trip.destination_name} ${trip.destination_country ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(matching.length / 9))
  const currentPage = Math.min(page, pageCount)
  const visible = matching.slice((currentPage - 1) * 9, currentPage * 9)

  return <div className="mx-auto max-w-7xl space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-teal-800">{text('Your travel collection')}</p><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{text('My Trips')}</h1><p className="mt-2 text-sm text-slate-600 sm:text-base">{text('Pick up a plan, explore your itinerary, or start somewhere new.')}</p></div>
      <div className="flex flex-wrap gap-2"><Button asChild className="h-11 rounded-xl bg-[#075b60] px-5 text-white hover:bg-[#074a4f]"><Link to="/ai-guide">{text('Plan with AI')}</Link></Button><Button onClick={beginCreate} variant="outline" className="h-11 rounded-xl px-5">{text('Create manually')}</Button></div>
    </div>

    {formOpen && <section ref={formSection} className="scroll-mt-4 rounded-2xl border border-teal-200 bg-white p-4 shadow-sm sm:p-6" aria-label={text(editing ? 'Edit trip' : 'Create trip')}>
      <div className="mb-5 flex items-center justify-between gap-3"><h2 className="text-xl font-bold text-slate-900">{text(editing ? 'Edit trip' : 'Create a trip')}</h2><Button variant="ghost" type="button" onClick={() => setFormOpen(false)}>{text('Cancel')}</Button></div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">{text('Trip title')}<Input className="mt-2 h-11" value={fields.title} onChange={event => setFields({ ...fields, title: event.target.value })} maxLength={160} required /></label>
        <label className="text-sm font-semibold text-slate-700">{text('Destination city')}<Input className="mt-2 h-11" value={fields.destination_name} onChange={event => { setFields({ ...fields, destination_name: event.target.value }); setVerified(null) }} maxLength={160} required /></label>
        {editing && <><label className="text-sm font-semibold text-slate-700">{text('Country (optional)')}<Input className="mt-2 h-11" value={fields.destination_country} onChange={event => setFields({ ...fields, destination_country: event.target.value })} maxLength={120} /></label><label className="text-sm font-semibold text-slate-700">{text('Destination timezone')}<Input className="mt-2 h-11" list="trip-timezones" placeholder={text("e.g. Europe/Madrid")} value={fields.destination_timezone} onChange={event => setFields({ ...fields, destination_timezone: event.target.value })} maxLength={80} required /><span className="mt-1 block text-xs font-normal text-slate-500">{text('Use the destination’s IANA timezone, not your current timezone.')}</span></label><datalist id="trip-timezones"><option value="Europe/Madrid" /><option value="Europe/Rome" /><option value="Europe/Paris" /><option value="Europe/London" /><option value="America/New_York" /><option value="Asia/Tokyo" /></datalist></>}
        <label className="text-sm font-semibold text-slate-700">{text('Start date')}<Input className="mt-2 h-11" type="date" value={fields.start_date} onChange={event => { setFields({ ...fields, start_date: event.target.value }); setVerified(null) }} required /></label>
        <label className="text-sm font-semibold text-slate-700">{text('End date')}<Input className="mt-2 h-11" type="date" min={fields.start_date} value={fields.end_date} onChange={event => { setFields({ ...fields, end_date: event.target.value }); setVerified(null) }} required /></label>
        {!editing && <div className="sm:col-span-2"><TripDestinationPreview key={`${fields.destination_name}|${fields.start_date}|${fields.end_date}`} session={session} name={fields.destination_name} start={fields.start_date} end={fields.end_date} onVerified={preview => setVerified(preview ? { searchName: fields.destination_name, start: fields.start_date, end: fields.end_date, preview } : null)} /></div>}
        {editing && <label className="text-sm font-semibold text-slate-700">{text('Status')}<select className="mt-2 h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={fields.status} onChange={event => setFields({ ...fields, status: event.target.value as TripStatus })}><option value="draft">{text('Draft')}</option><option value="upcoming">{text('Upcoming')}</option><option value="active">{text('Active')}</option><option value="completed">{text('Completed')}</option></select></label>}
        {formError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{formError}</p>}
        <div className="sm:col-span-2"><Button disabled={save.isPending || (!editing && !verifiedCurrent)} className="h-11 rounded-xl bg-[#075b60] px-6 text-white hover:bg-[#074a4f]">{text(save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create trip with days')}</Button></div>
      </form>
    </section>}

    <section className="space-y-4" aria-label={text('Find a trip')}>
      <label className="block max-w-lg text-sm font-semibold text-slate-700">{text('Search your trips')}<Input type="search" className="mt-2 h-11 rounded-xl bg-white" placeholder={text('Trip name, city, or country')} value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></label>
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 pb-2" role="group" aria-label={text('Filter trips')}>
        {(['all', 'upcoming', 'draft', 'active', 'completed'] as const).map(value => <Button key={value} type="button" variant={filter === value ? 'secondary' : 'ghost'} aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(1) }} className="h-11 shrink-0 rounded-xl capitalize">{value === 'all' ? text('All trips') : text(value === 'upcoming' ? 'Upcoming' : value === 'draft' ? 'Draft' : value === 'active' ? 'Active' : 'Completed')}<span className="ml-1 rounded-full bg-white/80 px-2 py-0.5 text-xs text-slate-600">{(list.data ?? []).filter(trip => value === 'all' || trip.status === value).length}</span></Button>)}
      </div>
    </section>
    {actionError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{actionError}</p>}
    {list.isPending ? <p role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-600">{text('Loading your trips...')}</p> : list.isError ? <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-700">{text('Your trips could not load.')} <Button variant="outline" onClick={() => void list.refetch()}>{text('Try again')}</Button></div> : visible.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center"><span aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-2xl bg-teal-50 text-2xl text-teal-800">+</span><h2 className="mt-4 text-xl font-bold text-slate-900">{text(search ? 'No matching trips' : filter === 'all' ? 'No trips yet' : 'No trips with this status')}</h2><p className="mt-2 text-sm text-slate-600">{text(filter === 'all' && !search ? 'Tell your guide where you want to go. Build the details together.' : 'Try another search or status to find your trip.')}</p>{filter === 'all' && !search ? <Link to="/ai-guide" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#075b60] px-5 text-sm font-semibold text-white hover:bg-[#074a4f]">{text('Plan your first trip')}</Link> : <Button variant="outline" className="mt-5" onClick={() => { setFilter('all'); setSearch(''); setPage(1) }}>{text('Clear filters')}</Button>}</div> :
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map(trip => <article key={trip.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md">
        <PlacePhoto session={session} tripId={trip.id} name={[trip.destination_name, trip.destination_country].filter(Boolean).join(', ')} className="h-44" />
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4"><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold capitalize text-teal-900">{text(trip.status === 'upcoming' ? 'Upcoming' : trip.status === 'draft' ? 'Draft' : trip.status === 'active' ? 'Active' : 'Completed')}</span><span className="text-xs text-slate-600">{trip.destination_name}{trip.destination_country ? `, ${trip.destination_country}` : ''}</span></div>
        <div className="flex flex-1 flex-col p-5"><h2 className="break-words text-lg font-bold text-slate-950">{trip.title}</h2><p className="mt-2 text-sm text-slate-600">{dateRange(trip.start_date, trip.end_date)}</p>
          <div className="mt-4 flex items-center gap-2"><TripPrimaryAction session={session} trip={trip} className="flex-1" /><details className="relative"><summary aria-label={`${text('Options for')} ${trip.title}`} className="grid min-h-11 w-11 cursor-pointer list-none place-items-center rounded-xl border border-border text-xl text-slate-600">⋯</summary><div className="absolute bottom-12 right-0 z-10 w-40 rounded-xl border border-border bg-white p-1 shadow-lg"><Button asChild variant="ghost" className="w-full justify-start"><Link to={`/ai-guide?trip=${encodeURIComponent(trip.id)}&view=plan`}>{text('Edit plan')}</Link></Button><Button variant="ghost" className="w-full justify-start" onClick={() => beginEdit(trip)}>{text('Edit details')}</Button><Button variant="ghost" className="w-full justify-start text-red-700" onClick={() => void removeTrip(trip)} disabled={remove.isPending}>{text('Delete trip')}</Button></div></details></div>
        </div>
      </article>)}</div>}
    {!list.isPending && !list.isError && matching.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3"><Button variant="outline" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{text('Previous')}</Button><span className="text-sm text-slate-600">{text('Page')} {currentPage} {text('of')} {pageCount} · {matching.length} {text('trips')}</span><Button variant="outline" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>{text('Next')}</Button></div>}
  </div>
}
