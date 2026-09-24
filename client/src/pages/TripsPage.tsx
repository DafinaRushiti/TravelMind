import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { TripDestinationPreview, type VerifiedTripPreview } from '../components/TripDestinationPreview'
import { tripRequest, type Trip, type TripStatus } from '../services/trips'

interface TripFields {
  title: string; destination_name: string; destination_country: string;
  destination_timezone: string; start_date: string; end_date: string; status: TripStatus;
}
const emptyFields: TripFields = { title: '', destination_name: '', destination_country: '', destination_timezone: '', start_date: '', end_date: '', status: 'draft' }

export function TripsPage({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Trip | null>(null)
  const [fields, setFields] = useState<TripFields>(emptyFields)
  const [verified, setVerified] = useState<{ searchName: string; start: string; end: string; preview: VerifiedTripPreview } | null>(null)
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')
  const [filter, setFilter] = useState<'all' | TripStatus>('all')
  const verifiedCurrent = verified && verified.searchName === fields.destination_name && verified.start === fields.start_date && verified.end === fields.end_date ? verified : null
  const list = useQuery({
    queryKey: ['trips', session.user.id, page],
    queryFn: () => tripRequest<{ trips: Trip[]; page: number; hasMore: boolean }>(session, `/api/trips?page=${page}`),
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
      if (!verifiedCurrent) throw new Error('Verify the destination and dates before creating the trip.')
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
    if (fields.end_date < fields.start_date) { setFormError('End date must be on or after start date.'); return }
    if (!editing && !verifiedCurrent) { setFormError('Choose and verify a city before creating the trip.'); return }
    try { await save.mutateAsync() } catch (cause) { setFormError(cause instanceof Error ? cause.message : 'Could not save trip.') }
  }
  async function removeTrip(trip: Trip) {
    if (!window.confirm(`Delete “${trip.title}” and its itinerary? This cannot be undone.`)) return
    setActionError('')
    try { await remove.mutateAsync(trip) } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Could not delete trip.') }
  }
  const visible = (list.data?.trips ?? []).filter(trip => filter === 'all' || trip.status === filter)

  return <div className="mx-auto max-w-7xl space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">My Trips</h1><p className="mt-1 text-slate-600">Every adventure, in one place.</p></div>
      <Button onClick={beginCreate} className="h-11 rounded-xl bg-[#075b60] px-5 text-white hover:bg-[#074a4f]">+ Create trip</Button>
    </div>

    {formOpen && <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm sm:p-6" aria-label={editing ? 'Edit trip' : 'Create trip'}>
      <div className="mb-5 flex items-center justify-between gap-3"><h2 className="text-xl font-bold text-slate-900">{editing ? 'Edit trip' : 'Create a trip'}</h2><Button variant="ghost" type="button" onClick={() => setFormOpen(false)}>Cancel</Button></div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">Trip title<Input className="mt-2 h-11" value={fields.title} onChange={event => setFields({ ...fields, title: event.target.value })} maxLength={160} required /></label>
        <label className="text-sm font-semibold text-slate-700">Destination city<Input className="mt-2 h-11" value={fields.destination_name} onChange={event => { setFields({ ...fields, destination_name: event.target.value }); setVerified(null) }} maxLength={160} required /></label>
        {editing && <><label className="text-sm font-semibold text-slate-700">Country (optional)<Input className="mt-2 h-11" value={fields.destination_country} onChange={event => setFields({ ...fields, destination_country: event.target.value })} maxLength={120} /></label><label className="text-sm font-semibold text-slate-700">Destination timezone<Input className="mt-2 h-11" list="trip-timezones" placeholder="e.g. Europe/Madrid" value={fields.destination_timezone} onChange={event => setFields({ ...fields, destination_timezone: event.target.value })} maxLength={80} required /><span className="mt-1 block text-xs font-normal text-slate-500">Use the destination’s IANA timezone, not your current timezone.</span></label><datalist id="trip-timezones"><option value="Europe/Madrid" /><option value="Europe/Rome" /><option value="Europe/Paris" /><option value="Europe/London" /><option value="America/New_York" /><option value="Asia/Tokyo" /></datalist></>}
        <label className="text-sm font-semibold text-slate-700">Start date<Input className="mt-2 h-11" type="date" value={fields.start_date} onChange={event => { setFields({ ...fields, start_date: event.target.value }); setVerified(null) }} required /></label>
        <label className="text-sm font-semibold text-slate-700">End date<Input className="mt-2 h-11" type="date" min={fields.start_date} value={fields.end_date} onChange={event => { setFields({ ...fields, end_date: event.target.value }); setVerified(null) }} required /></label>
        {!editing && <div className="sm:col-span-2"><TripDestinationPreview key={`${fields.destination_name}|${fields.start_date}|${fields.end_date}`} session={session} name={fields.destination_name} start={fields.start_date} end={fields.end_date} onVerified={preview => setVerified(preview ? { searchName: fields.destination_name, start: fields.start_date, end: fields.end_date, preview } : null)} /></div>}
        {editing && <label className="text-sm font-semibold text-slate-700">Status<select className="mt-2 h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={fields.status} onChange={event => setFields({ ...fields, status: event.target.value as TripStatus })}><option value="draft">Draft</option><option value="upcoming">Upcoming</option><option value="active">Active</option><option value="completed">Completed</option></select></label>}
        {formError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{formError}</p>}
        <div className="sm:col-span-2"><Button disabled={save.isPending || (!editing && !verifiedCurrent)} className="h-11 rounded-xl bg-[#075b60] px-6 text-white hover:bg-[#074a4f]">{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create trip with days'}</Button></div>
      </form>
    </section>}

    <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3" role="group" aria-label="Filter trips">
      {(['all', 'upcoming', 'draft', 'active', 'completed'] as const).map(value => <Button key={value} type="button" variant={filter === value ? 'secondary' : 'ghost'} aria-pressed={filter === value} onClick={() => setFilter(value)} className="capitalize">{value === 'all' ? 'All trips' : value}</Button>)}
    </div>
    {actionError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{actionError}</p>}
    {list.isPending ? <p role="status" className="rounded-2xl bg-white p-8 text-slate-600">Loading your trips…</p> : list.isError ? <div role="alert" className="rounded-2xl bg-white p-8 text-slate-700">Could not load trips. Check that the API is running. <Button variant="outline" onClick={() => void list.refetch()}>Try again</Button></div> : visible.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center"><h2 className="text-xl font-bold text-slate-900">{filter === 'all' ? 'No trips yet' : `No ${filter} trips on this page`}</h2><p className="mt-2 text-slate-600">{filter === 'all' ? 'Start with a destination and dates. You can add the itinerary next.' : 'Try another status or page.'}</p></div> :
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map(trip => <article key={trip.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex h-28 items-end bg-gradient-to-br from-sky-100 via-teal-50 to-white p-4"><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold capitalize text-teal-800 shadow-sm">{trip.status}</span></div>
        <div className="p-5"><h2 className="text-xl font-bold text-slate-950">{trip.title}</h2><p className="mt-1 text-slate-700">{trip.destination_name}{trip.destination_country ? `, ${trip.destination_country}` : ''}</p><p className="mt-3 text-sm text-slate-600">{trip.start_date} – {trip.end_date}</p><p className="mt-1 text-xs text-slate-500">{trip.destination_timezone}</p>
          <div className="mt-5 flex flex-wrap gap-2"><Button asChild className="bg-[#075b60] text-white hover:bg-[#074a4f]"><Link to={`/ai-guide?trip=${trip.id}`}>Continue planning</Link></Button><Button asChild variant="outline"><Link to={`/trips/${trip.id}`}>Open itinerary</Link></Button><Button variant="outline" onClick={() => beginEdit(trip)}>Edit details</Button><Button variant="ghost" className="text-red-700 hover:text-red-800" onClick={() => void removeTrip(trip)} disabled={remove.isPending}>Delete</Button></div>
        </div>
      </article>)}</div>}
    <div className="flex items-center justify-between gap-3"><Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm text-slate-600">Page {page}</span><Button variant="outline" disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>Next</Button></div>
  </div>
}
