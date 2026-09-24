import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import type { DayPlanPreview } from './NewTripDayPreview'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'

type Proposal = {
  id: string; title: string; destination_name: string; destination_country: string | null;
  start_date: string; end_date: string; day_date: string; expires_at: string;
  status: 'pending' | 'applied'; trip_id: string | null;
  operations: { placeId: string; name: string; startTime: string; durationMinutes: number }[];
}

export function NewTripConfirmation({ session, trip, dayPlan, onSaved }: { session: Session; trip: VerifiedTripPreview; dayPlan: DayPlanPreview; onSaved: () => void }) {
  const [title, setTitle] = useState(`${trip.destination.name} trip`)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const create = useMutation({
    mutationFn: () => authenticatedRequest<{ proposal: Proposal }>(session, '/api/ai/new-trip/proposals', {
      method: 'POST', body: JSON.stringify({ title: title.trim(), destination_id: trip.destination.id, destination_name: trip.destination.name,
        destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date,
        day_date: dayPlan.day_date, items: dayPlan.items.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) }),
    }),
    onSuccess: result => setProposal(result.proposal),
  })
  const apply = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: { id: string; status: 'applied'; trip_id: string } }>(session, `/api/ai/new-trip/proposals/${id}/apply`, { method: 'POST' }),
    onSuccess: result => { setProposal(previous => previous ? { ...previous, status: 'applied', trip_id: result.proposal.trip_id } : previous); onSaved() },
  })
  const check = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: Proposal }>(session, `/api/ai/new-trip/proposals/${id}`),
    onSuccess: result => { setProposal(result.proposal); if (result.proposal.status === 'applied') onSaved() },
  })
  return <section className="mt-4 rounded-xl border border-teal-200 bg-white p-4" aria-label="Confirm new trip">
    <h3 className="font-bold text-slate-950">Review before saving</h3>
    {!proposal && <><p className="mt-1 text-sm text-slate-600">Preparing a confirmation snapshot re-verifies every place. Your trip is not created yet.</p><label className="mt-3 block text-sm font-medium text-slate-800">Trip name<input aria-label="New trip name" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 px-3" maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label><Button type="button" className="mt-3" disabled={!title.trim() || create.isPending} onClick={() => create.mutate()}>{create.isPending ? 'Preparing review…' : 'Prepare final review'}</Button>{create.isError && <p role="alert" className="mt-2 text-sm text-red-700">{create.error.message}</p>}</>}
    {proposal && <div className="mt-3 rounded-xl bg-sky-50 p-4"><p className="font-semibold text-slate-950">{proposal.title}</p><p className="text-sm text-slate-700">{proposal.destination_name} · {proposal.start_date}–{proposal.end_date}</p><p className="mt-2 text-sm font-medium text-slate-900">Stops for {proposal.day_date}; all other days start empty:</p><ol className="mt-2 space-y-1 text-sm text-slate-700">{proposal.operations.map(item => <li key={item.placeId}>{item.startTime} · {item.name} · {item.durationMinutes} min suggested</li>)}</ol>{proposal.status === 'pending' ? <><p className="mt-3 text-xs text-slate-600">This exact proposal expires at {new Date(proposal.expires_at).toLocaleTimeString()}. Confirming creates the trip, all its days, and these stops together.</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" disabled={apply.isPending} onClick={() => apply.mutate(proposal.id)}>{apply.isPending ? 'Creating trip…' : 'Confirm and create trip'}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => setProposal(null)}>Cancel review</Button></div>{apply.isError && <div role="alert" className="mt-2 text-sm text-red-700"><p>{apply.error.message} The result may have been saved; check this proposal before starting another.</p><Button type="button" size="sm" variant="outline" className="mt-2" disabled={check.isPending} onClick={() => check.mutate(proposal.id)}>Check save status</Button></div>}{check.isError && <p role="alert" className="mt-2 text-sm text-red-700">{check.error.message} You can retry confirmation with the same proposal ID.</p>}</> : <p role="status" className="mt-3 text-sm font-medium text-teal-900">Trip saved. {proposal.trip_id && <Link className="underline" to={`/trips/${proposal.trip_id}`}>Open your trip</Link>}</p>}</div>}
  </section>
}
