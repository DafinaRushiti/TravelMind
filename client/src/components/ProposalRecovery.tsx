import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { forgetProposal, storedProposal, type ProposalKind } from '../services/proposal-recovery'
import { Button } from './ui/button'

type NewTripSnapshot = { origin?: { name: string; address: string; return_to_origin: boolean } | null; id: string; status: 'pending' | 'applied'; title: string; destination_name: string; start_date: string; end_date: string; day_date: string; expires_at: string; trip_id: string | null; operations: { placeId: string; name: string; startTime: string; durationMinutes: number }[]; multi_day_operations?: { dayDate: string; placeId: string; name: string; startTime: string; durationMinutes: number }[] | null; fixed_commitments?: { dayDate: string; placeId: string }[]; schedule_reviews?: { day_date: string; note: string; status: string; totalWalkingMeters: number | null; totalWalkingMinutes: number | null }[] }
type ItinerarySnapshot = { id: string; status: 'pending' | 'applied'; trip_id: string; expires_at: string; items: { day_id: string; date: string | null; favorite_id: string; name: string; address: string | null; start_time: string; duration_minutes: number }[] }
type DayRevisionSnapshot = { id: string; status: 'pending' | 'applied'; trip_id: string; day_id: string; expires_at: string; items: { item_id: string; name: string; start_time: string; duration_minutes: number }[]; removed: string[] }
type Snapshot = { kind: 'new-trip'; proposal: NewTripSnapshot } | { kind: 'itinerary'; proposal: ItinerarySnapshot } | { kind: 'day-revision'; proposal: DayRevisionSnapshot }

export function ProposalRecovery({ session, onSaved }: { session: Session; onSaved: () => void }) {
  const [pending, setPending] = useState(() => [storedProposal(session.user.id, 'new-trip'), storedProposal(session.user.id, 'itinerary'), storedProposal(session.user.id, 'day-revision')].filter((value): value is NonNullable<typeof value> => value !== null))
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const check = useMutation({
    mutationFn: async (item: { id: string; kind: ProposalKind }) => {
      const result = await authenticatedRequest<{ proposal: NewTripSnapshot | ItinerarySnapshot | DayRevisionSnapshot }>(session, `/api/ai/${item.kind}/proposals/${item.id}`)
      return { kind: item.kind, proposal: result.proposal } as Snapshot
    },
    onSuccess: result => { setSnapshot(result); if (result.proposal.status === 'applied') onSaved() },
  })
  const apply = useMutation({
    mutationFn: async () => {
      if (!snapshot) throw new Error('Check the proposal first.')
      await authenticatedRequest(session, `/api/ai/${snapshot.kind}/proposals/${snapshot.proposal.id}/apply`, { method: 'POST' })
    },
    onSuccess: () => { if (snapshot) { forgetProposal(session.user.id, snapshot.kind); setPending(values => values.filter(value => value.kind !== snapshot.kind)); setSnapshot(null); onSaved() } },
  })
  if (!pending.length) return null
  const expired = snapshot?.proposal.status === 'pending' && Date.parse(snapshot.proposal.expires_at) <= now
  return <section className="rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Recover confirmation">
    <h2 className="font-bold text-slate-950">Review an earlier confirmation</h2>
    <p className="mt-1 text-sm text-slate-700">A proposal from this tab survived refresh. Check its current server status before saving anything again.</p>
    <div className="mt-3 flex flex-wrap gap-2">{pending.map(item => <Button key={item.kind} type="button" variant="outline" disabled={check.isPending || apply.isPending} onClick={() => { setSnapshot(null); check.mutate(item) }}>Check {item.kind === 'new-trip' ? 'new trip' : 'trip change'} status</Button>)}</div>
    {check.isPending && <p role="status" className="mt-2 text-sm">Checking saved status…</p>}
    {check.isError && <p role="alert" className="mt-2 text-sm text-red-700">{check.error.message} Try the status check again before creating another proposal.</p>}
    {snapshot && <div className="mt-3 rounded-lg bg-white p-3 text-sm">
      {snapshot.kind === 'new-trip' ? <><p className="font-semibold">{snapshot.proposal.title} · {snapshot.proposal.destination_name}</p><p className="mt-1 text-teal-900">{snapshot.proposal.origin ? `Start each day at ${snapshot.proposal.origin.name} ? ${snapshot.proposal.origin.address}. ${snapshot.proposal.origin.return_to_origin ? 'Includes a return walk.' : 'Ends at the last stop; no return walk.'}` : 'No starting place selected.'}</p><p>{snapshot.proposal.start_date}–{snapshot.proposal.end_date}</p><ol className="mt-2 list-inside list-decimal">{(snapshot.proposal.multi_day_operations ?? snapshot.proposal.operations.map(item => ({ ...item, dayDate: snapshot.proposal.day_date }))).map(item => <li key={`${item.dayDate}:${item.placeId}`}>{item.dayDate} · {item.startTime} · {item.name} · {item.durationMinutes} min{snapshot.proposal.fixed_commitments?.some(fixed => fixed.dayDate === item.dayDate && fixed.placeId === item.placeId) ? ' · user-reported fixed plan' : ''}</li>)}</ol>{snapshot.proposal.schedule_reviews?.map(review => <p key={review.day_date} className="mt-2 text-xs text-slate-700">{review.day_date}: {review.note}{review.totalWalkingMeters !== null ? ` Mapbox: ${(review.totalWalkingMeters / 1000).toFixed(1)} km, ${review.totalWalkingMinutes} min walking.` : ''}</p>)}</> : snapshot.kind === 'itinerary' ? <><p className="font-semibold">Trip change · {snapshot.proposal.items.length} proposed stop(s)</p><ol className="mt-2 list-inside list-decimal">{snapshot.proposal.items.map(item => <li key={`${item.day_id}:${item.favorite_id}`}>{item.date ?? 'Unknown day'} · {item.start_time} · {item.name} · {item.duration_minutes} min{item.address ? ` · ${item.address}` : ''}</li>)}</ol></> : <><p className="font-semibold">Saved day revision · {snapshot.proposal.items.length} remaining stop(s)</p><ol className="mt-2 list-inside list-decimal">{snapshot.proposal.items.map(item => <li key={item.item_id}>{item.start_time} · {item.name} · {item.duration_minutes} min</li>)}</ol>{snapshot.proposal.removed.length ? <p className="mt-2 font-medium">Will remove: {snapshot.proposal.removed.join(', ')}</p> : null}<p className="mt-2 text-xs">Visit times and durations are suggestions; check opening hours.</p></>}
      {snapshot.proposal.status === 'applied' ? <p role="status" className="mt-3 text-teal-900">Already saved. {snapshot.proposal.trip_id && <Link to={`/trips/${snapshot.proposal.trip_id}`} className="underline">Open your trip</Link>}</p> : <><p className="mt-3">{expired ? 'This proposal expired. It cannot be confirmed.' : `Pending until ${new Date(snapshot.proposal.expires_at).toLocaleString()}. Nothing has been applied yet.`}</p><Button type="button" className="mt-2" disabled={Boolean(expired) || apply.isPending || (snapshot.kind === 'itinerary' && snapshot.proposal.items.some(item => item.name === 'Saved place unavailable' || !item.date)) || (snapshot.kind === 'day-revision' && snapshot.proposal.items.some(item => item.name === 'Stop unavailable'))} onClick={() => apply.mutate()}>{apply.isPending ? 'Saving…' : 'Confirm this exact proposal'}</Button></>}
      {apply.isError && <p role="alert" className="mt-2 text-red-700">{apply.error.message} Check its status again before retrying.</p>}
    </div>}
    <Button type="button" variant="ghost" className="mt-2" disabled={apply.isPending} onClick={() => { const kind = snapshot?.kind ?? pending[0].kind; forgetProposal(session.user.id, kind); setPending(values => values.filter(value => value.kind !== kind)); setSnapshot(null) }}>Forget local recovery target</Button>
  </section>
}
