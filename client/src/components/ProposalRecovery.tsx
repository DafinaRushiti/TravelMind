import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { forgetProposal, storedProposal, type ProposalKind } from '../services/proposal-recovery'
import { Button } from './ui/button'
import { useUiCopy, type UiCopyKey } from '../lib/ui-copy'

type NewTripSnapshot = { origin?: { name: string; address: string; return_to_origin: boolean } | null; id: string; status: 'pending' | 'applied'; title: string; destination_name: string; start_date: string; end_date: string; day_date: string; expires_at: string; trip_id: string | null; operations: { placeId: string; name: string; startTime: string; durationMinutes: number }[]; multi_day_operations?: { dayDate: string; placeId: string; name: string; startTime: string; durationMinutes: number }[] | null; fixed_commitments?: { dayDate: string; placeId: string }[]; schedule_reviews?: { day_date: string; note: string; status: string; totalWalkingMeters: number | null; totalWalkingMinutes: number | null }[] }
type ItinerarySnapshot = { id: string; status: 'pending' | 'applied'; trip_id: string; expires_at: string; items: { day_id: string; date: string | null; favorite_id: string; name: string; address: string | null; start_time: string; duration_minutes: number }[] }
type DayRevisionSnapshot = { id: string; status: 'pending' | 'applied'; trip_id: string; day_id: string; expires_at: string; items: { item_id: string; name: string; start_time: string; duration_minutes: number }[]; removed: string[]; fixed_changes?: string[]; route?: { distanceMeters: number; durationSeconds: number } | null; schedule_review?: { note: string } }
type Snapshot = ({ kind: 'new-trip'; proposal: NewTripSnapshot } | { kind: 'itinerary'; proposal: ItinerarySnapshot } | { kind: 'day-revision'; proposal: DayRevisionSnapshot } | { kind: 'saved-plan'; proposal: SavedPlanSnapshot }) & { tripSummary?: { title: string; destination_name: string } }

type Visit = { item_id?: string | null; place_id: string; name: string; start_time: string; duration_minutes: number }
type SavedPlanSnapshot = { id: string; status: 'pending' | 'applied'; trip_id: string; expires_at: string; days: { day_id: string; day_date: string; items: Visit[]; full_schedule: Visit[]; retained_stop_count: number; availability_notice?: string | null; schedule_review: { note: string } }[] }
type ReviewDay = { key: string; date: string; visits: { key: string; text: string }[]; notes: string[] }
const kinds: ProposalKind[] = ['new-trip', 'itinerary', 'day-revision', 'saved-plan']
function endpoint(kind: ProposalKind, id: string) {
  return kind === 'saved-plan' ? `/api/ai/itinerary/day-proposals/${id}` : `/api/ai/${kind}/proposals/${id}`
}
function planLink(snapshot: Snapshot) {
  const dayId = snapshot.kind === 'day-revision' ? snapshot.proposal.day_id : snapshot.kind === 'saved-plan' ? snapshot.proposal.days[0]?.day_id : snapshot.kind === 'itinerary' ? snapshot.proposal.items[0]?.day_id : undefined
  return `/ai-guide?trip=${snapshot.proposal.trip_id}${dayId ? `&day=${dayId}` : ''}&view=plan`
}
function recoveryDays(snapshot: Snapshot, text: (key: UiCopyKey) => string): ReviewDay[] {
  if (snapshot.kind === 'new-trip') {
    const proposal = snapshot.proposal
    const operations = proposal.multi_day_operations ?? proposal.operations.map(item => ({ ...item, dayDate: proposal.day_date }))
    const range: string[] = []
    const first = Date.parse(proposal.start_date), last = Date.parse(proposal.end_date)
    if (Number.isFinite(first) && Number.isFinite(last) && last >= first && (last - first) / 86400000 < 366) for (let date = first; date <= last; date += 86400000) range.push(new Date(date).toISOString().slice(0, 10))
    const dates = [...new Set([...range, proposal.day_date, ...operations.map(item => item.dayDate), ...(proposal.schedule_reviews ?? []).map(day => day.day_date)])].filter(Boolean).sort()
    return dates.map(date => ({ key: date, date, visits: operations.filter(item => item.dayDate === date).map(item => ({ key: item.placeId, text: `${item.startTime} · ${item.name} · ${item.durationMinutes} min${proposal.fixed_commitments?.some(fixed => fixed.dayDate === date && fixed.placeId === item.placeId) ? ` · ${text('user-reported fixed plan')}` : ''}` })), notes: (proposal.schedule_reviews ?? []).filter(day => day.day_date === date).map(day => `${day.note}${day.totalWalkingMeters !== null ? ` Mapbox: ${(day.totalWalkingMeters / 1000).toFixed(1)} km, ${day.totalWalkingMinutes} min walking.` : ''}`) }))
  }
  if (snapshot.kind === 'saved-plan') return snapshot.proposal.days.map(day => ({ key: day.day_id, date: day.day_date, visits: day.full_schedule.map(item => ({ key: item.item_id ?? item.place_id, text: `${item.start_time} · ${item.name} · ${item.duration_minutes} min${item.item_id ? ` · ${text('existing stop')}` : ` · ${text('new stop')}`}` })), notes: [`${day.items.length} ${text('new')}; ${day.retained_stop_count} ${text('retained')}.`, day.schedule_review.note, ...(day.availability_notice ? [day.availability_notice] : [])] }))
  if (snapshot.kind === 'day-revision') return [{ key: snapshot.proposal.day_id, date: text('Saved day revision'), visits: snapshot.proposal.items.map(item => ({ key: item.item_id, text: `${item.start_time} · ${item.name} · ${item.duration_minutes} min` })), notes: [...(snapshot.proposal.removed.length ? [`${text('Will remove:')} ${snapshot.proposal.removed.join(', ')}`] : []), ...(snapshot.proposal.fixed_changes?.length ? [text('Fixed stops changed:') + ' ' + snapshot.proposal.fixed_changes.join(', ')] : []), ...(snapshot.proposal.schedule_review ? [snapshot.proposal.schedule_review.note] : []), snapshot.proposal.route ? text('Mapbox walking:') + ' ' + (snapshot.proposal.route.distanceMeters / 1000).toFixed(1) + ' km, ' + Math.round(snapshot.proposal.route.durationSeconds / 60) + ' min.' : text('Walking route unavailable; check travel time.'), text('Visit times and durations are suggestions; check opening hours.')] }]
  return [...new Set(snapshot.proposal.items.map(item => item.day_id))].map(id => ({ key: id, date: snapshot.proposal.items.find(item => item.day_id === id)?.date ?? text('Unknown day'), visits: snapshot.proposal.items.filter(item => item.day_id === id).map(item => ({ key: item.favorite_id, text: `${item.date ?? text('Unknown day')} · ${item.start_time} · ${item.name} · ${item.duration_minutes} min${item.address ? ` · ${item.address}` : ''}` })), notes: [] }))
}

export function ProposalRecovery({ session, onSaved, onBlocked }: { session: Session; onSaved: () => void; onBlocked?: (blocked: boolean) => void }) {
  const text = useUiCopy()
  const readPending = () => kinds.map(kind => storedProposal(session.user.id, kind)).filter((value): value is NonNullable<typeof value> => value !== null)
  const [pending, setPending] = useState(readPending)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [now, setNow] = useState(Date.now())
  const mounted = useRef(true)
  const applyLock = useRef(false)
  useEffect(() => { mounted.current = true; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => { mounted.current = false; window.clearInterval(timer) } }, [])
  useEffect(() => { const refresh = () => { setPending(values => values.filter(value => storedProposal(session.user.id, value.kind)?.id === value.id)); setSnapshot(value => value && storedProposal(session.user.id, value.kind)?.id !== value.proposal.id ? null : value) }; window.addEventListener('travelmind-proposal-change', refresh); return () => window.removeEventListener('travelmind-proposal-change', refresh) }, [session.user.id])
  const check = useMutation({
    mutationFn: async (item: { id: string; kind: ProposalKind }) => {
      const result = await authenticatedRequest<{ proposal: NewTripSnapshot | ItinerarySnapshot | DayRevisionSnapshot | SavedPlanSnapshot }>(session, endpoint(item.kind, item.id))
      if (result.proposal.id !== item.id) throw new Error(text('The proposal response did not match this reminder.'))
      const tripSummary = item.kind !== 'new-trip' && result.proposal.trip_id ? (await authenticatedRequest<{ trip: { title: string; destination_name: string } }>(session, `/api/trips/${result.proposal.trip_id}`)).trip : undefined
      if (item.kind !== 'new-trip' && (!tripSummary || typeof tripSummary.title !== 'string' || typeof tripSummary.destination_name !== 'string')) throw new Error(text('Could not load the trip for this proposal. Check its status again.'))
      return { kind: item.kind, proposal: result.proposal, tripSummary } as Snapshot
    },
    onSuccess: result => { if (!mounted.current || storedProposal(session.user.id, result.kind)?.id !== result.proposal.id) return; setSnapshot(result); setReviewing(false); apply.reset(); if (result.proposal.status === 'applied') onSaved() },
  })
  const apply = useMutation({
    mutationFn: async (value: Snapshot) => {
      if (value.proposal.status !== 'pending' || !Number.isFinite(Date.parse(value.proposal.expires_at)) || Date.parse(value.proposal.expires_at) <= Date.now()) throw new Error(text('This proposal expired. Check its status again.'))
      await authenticatedRequest(session, `${endpoint(value.kind, value.proposal.id)}/apply`, { method: 'POST' })
    },
    onSettled: () => { applyLock.current = false },
    onSuccess: (_, value) => { forgetProposal(session.user.id, value.kind, value.proposal.id); if (!mounted.current) return; setPending(values => values.filter(item => item.id !== value.proposal.id)); setSnapshot(null); setReviewing(false); onSaved() },
  })
  useEffect(() => { onBlocked?.(check.isPending || apply.isPending || apply.isError) }, [check.isPending, apply.isPending, apply.isError, onBlocked])
  useEffect(() => () => onBlocked?.(false), [onBlocked])
  if (!pending.length) return null
  const expired = snapshot?.proposal.status === 'pending' && (!Number.isFinite(Date.parse(snapshot.proposal.expires_at)) || Date.parse(snapshot.proposal.expires_at) <= now)
  const days = snapshot ? recoveryDays(snapshot, text) : []
  const unavailable = snapshot && ((snapshot.kind === 'itinerary' && snapshot.proposal.items.some(item => item.name === 'Saved place unavailable' || !item.date)) || (snapshot.kind === 'day-revision' && snapshot.proposal.items.some(item => item.name === 'Stop unavailable')))
  const busy = check.isPending || apply.isPending
  function dismiss() {
    const kind = snapshot?.kind ?? pending[0].kind
    forgetProposal(session.user.id, kind); setPending(values => values.filter(value => value.kind !== kind)); setSnapshot(null); setReviewing(false); check.reset(); apply.reset()
  }
  return <section className="shrink-0 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" aria-label={text('Unfinished save to check')}>
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h2 className="font-semibold text-slate-950">{text('Unfinished save to check')}</h2><p className="text-xs text-slate-700">{text('Check the saved status before continuing. The earlier preview may still need your confirmation.')}</p></div><Button type="button" variant="ghost" size="sm" disabled={busy || apply.isError} onClick={dismiss}>{text('Dismiss')}</Button></div>
    {(!snapshot || apply.isError) && <div className="mt-2 flex flex-wrap gap-2">{pending.filter(item => !apply.isError || item.kind === apply.variables?.kind).map(item => <Button key={item.kind} type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setSnapshot(null); setReviewing(false); check.mutate(item) }}>{text(apply.isError ? 'Check save status' : item.kind === 'new-trip' ? 'Check new trip status' : item.kind === 'saved-plan' ? 'Check added stops status' : item.kind === 'day-revision' ? 'Check day revision status' : 'Check trip change status')}</Button>)}</div>}
    {check.isPending && <p role="status" className="mt-2">{text('Checking saved status...')}</p>}
    {check.isError && <p role="alert" className="mt-2 text-red-700">{check.error.message} {text('Try the status check again.')}</p>}
    {snapshot && <div className="mt-2 min-w-0 rounded-lg bg-white p-3">
      <p className="break-words font-semibold">{snapshot.kind === 'new-trip' ? `${snapshot.proposal.title} · ${snapshot.proposal.destination_name}` : snapshot.tripSummary ? `${snapshot.tripSummary.title} · ${snapshot.tripSummary.destination_name}` : text('Trip change')}</p>
      <p className="text-xs text-slate-600">{snapshot.kind === 'new-trip' ? `${snapshot.proposal.start_date} – ${snapshot.proposal.end_date} · ` : ''}{days.length} {text('day(s)')} · {days.reduce((count, day) => count + day.visits.length, 0)} {text('stop(s)')}</p>
      {snapshot.proposal.status === 'applied' ? <p role="status" className="mt-2 text-teal-900">{text('Already saved.')} {snapshot.proposal.trip_id && <Link to={planLink(snapshot)} className="underline">{text('Open trip')}</Link>}</p> : <>
        <p className="mt-2 text-xs">{expired ? text('This proposal expired. It cannot be confirmed.') : `${text('Awaiting confirmation until')} ${new Date(snapshot.proposal.expires_at).toLocaleString()}.`}</p>
        <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => setReviewing(value => !value)}>{text(reviewing ? 'Close review' : 'Review plan')}</Button>
      </>}
      {reviewing && <div className="mt-3 max-h-[35vh] space-y-2 overflow-y-auto break-words" aria-label={text('Exact recovered plan')}>
        {snapshot.kind === 'new-trip' && <p className="text-xs">{snapshot.proposal.origin ? `${text('Start each day at')} ${snapshot.proposal.origin.name} · ${snapshot.proposal.origin.address}. ${snapshot.proposal.origin.return_to_origin ? text('Includes a return walk.') : text('Ends at the last stop; no return walk.')}` : text('No starting place selected.')}</p>}
        {days.map(day => <details key={day.key} className="rounded-lg border border-slate-200 p-2"><summary className="cursor-pointer font-medium">{day.date} · {day.visits.length} {text('stops')}</summary><ol className="mt-2 list-inside list-decimal space-y-1 text-xs">{day.visits.map(visit => <li key={visit.key}>{visit.text}</li>)}</ol>{day.notes.map((note, index) => <p key={index} className="mt-2 text-xs text-slate-600">{note}</p>)}</details>)}
        <p className="text-xs">{text('This is the exact stored proposal. Opening hours and bookings need your verification.')}</p>
      </div>}
      {reviewing && snapshot.proposal.status === 'pending' && <Button type="button" size="sm" className="mt-3" disabled={Boolean(expired || unavailable) || busy || apply.isError} onClick={() => { if (applyLock.current || expired || apply.isError) return; applyLock.current = true; apply.mutate(snapshot) }}>{text(apply.isPending ? 'Saving...' : 'Confirm this exact proposal')}</Button>}
      {apply.isError && <p role="alert" className="mt-2 text-red-700">{apply.error.message} {text('The save result is uncertain. Check its status again before retrying.')}</p>}
    </div>}
    <p className="mt-2 text-[11px] text-slate-600">{text("Dismiss removes only this tab's reminder; saved trips stay unchanged.")}</p>
  </section>
}
