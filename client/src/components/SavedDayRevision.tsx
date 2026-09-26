import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { forgetProposal, rememberProposal } from '../services/proposal-recovery'
import { Button } from './ui/button'

type Revision = { id: string; trip_id: string; day_id: string; status: 'pending' | 'applied'; expires_at: string; items: { item_id: string; name: string; start_time: string; duration_minutes: number }[]; removed?: string[]; fixed_changes?: string[]; changes?: string[]; route?: { distanceMeters: number; durationSeconds: number } | null; schedule_review?: { note: string } }

export function SavedDayRevision({ session, tripId, dayId, fixedStops = [], onApplied, onAddRequest, chatRequest }: { session: Session; tripId: string; dayId: string; fixedStops?: string[]; onApplied: () => void; onAddRequest?: (request: string) => void; chatRequest?: string }) {
  const [request, setRequest] = useState('')
  const [pace, setPace] = useState<'relaxed' | 'balanced' | 'active' | 'full'>(chatRequest ? 'full' : 'balanced')
  const [foodStop, setFoodStop] = useState(false)
  const [maxWalkingKm, setMaxWalkingKm] = useState<number | null>(null)
  const [maxLegMeters, setMaxLegMeters] = useState<number | null>(null)
  const [startTime, setStartTime] = useState('08:00')
  const [endTime, setEndTime] = useState('20:00')
  const [allowFixedChanges, setAllowFixedChanges] = useState(false)
  const [proposal, setProposal] = useState<Revision | null>(null)
  const prepare = useMutation({
    mutationFn: (requestedChange: string) => authenticatedRequest<{ proposal: Revision }>(session, '/api/ai/day-revision/proposals', {
      method: 'POST', body: JSON.stringify({ trip_id: tripId, day_id: dayId, request: requestedChange, constraints: { pace, foodStop, maxWalkingKm, maxLegMeters, startTime, endTime }, allow_fixed_changes: allowFixedChanges }),
    }),
    onSuccess: result => { setProposal(result.proposal); rememberProposal(session.user.id, { id: result.proposal.id, kind: 'day-revision', tripId, dayId }) },
  })
  const apply = useMutation({
    mutationFn: (id: string) => authenticatedRequest(session, `/api/ai/day-revision/proposals/${id}/apply`, { method: 'POST' }),
    onSuccess: () => { forgetProposal(session.user.id, 'day-revision'); setProposal(null); setRequest(''); onApplied() },
  })
  const check = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: Revision }>(session, `/api/ai/day-revision/proposals/${id}`),
    onSuccess: result => { setProposal(result.proposal); if (result.proposal.status === 'applied') { forgetProposal(session.user.id, 'day-revision'); onApplied() } },
  })
  const expired = Boolean(proposal && Date.parse(proposal.expires_at) <= Date.now())
  const adding = /\b(add|include|insert|find)\b/i.test(request) && /\b(stop|place|food|restaurant|cafe|pasta|pizza|lunch|dinner|museum|mall|park|sight)\b/i.test(request)
  const lastChatRequest = useRef('')
  useEffect(() => {
    if (!chatRequest || chatRequest === lastChatRequest.current) return
    lastChatRequest.current = chatRequest
    setProposal(null)
    prepare.mutate(chatRequest)
  // The request text is the submission key; mutation state changes must not resubmit it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatRequest])
  if (chatRequest !== undefined) return <section className="rounded-xl border border-teal-200 bg-white p-4" aria-label="AI day change preview">
    <h3 className="font-semibold text-slate-950">Change this day</h3>
    <p className="mt-1 text-xs text-slate-600">Up to five mapped stops, including new stops without a time. Review exact times and order before saving.</p>
    {prepare.isPending && <p role="status" className="mt-3 text-sm">Preparing the change and checking the route…</p>}
    {prepare.isError && <p role="alert" className="mt-3 text-sm text-red-700">{prepare.error.message} Your trip is unchanged. <Button type="button" variant="outline" size="sm" onClick={() => prepare.mutate(chatRequest)}>Try again</Button></p>}
    {proposal && <div className="mt-3 space-y-3"><p className="text-xs font-semibold text-amber-900">Preview · not saved</p><ol className="space-y-1 text-sm">{proposal.items.map(item => <li key={item.item_id}>{item.start_time} · {item.name} · {item.duration_minutes} min</li>)}</ol>{proposal.removed?.length ? <p className="text-sm text-amber-900">Will remove: {proposal.removed.join(', ')}</p> : null}{proposal.route && <p className="text-xs text-slate-600">Walking route: {(proposal.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(proposal.route.durationSeconds / 60)} min</p>}{proposal.schedule_review && <p className="text-xs text-slate-600">{proposal.schedule_review.note}</p>}{proposal.fixed_changes?.length ? <p role="alert" className="text-sm text-amber-900">Fixed stops changed: {proposal.fixed_changes.join(', ')}. Review these in Plan.</p> : null}<div className="flex flex-wrap gap-2"><Button type="button" disabled={apply.isPending || expired || proposal.status === 'applied' || Boolean(proposal.fixed_changes?.length)} onClick={() => apply.mutate(proposal.id)}>Confirm exact changes</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { forgetProposal(session.user.id, 'day-revision'); setProposal(null) }}>Discard</Button></div>{apply.isError && <p role="alert" className="text-sm text-red-700">{apply.error.message} Check the saved result before retrying. <Button type="button" size="sm" variant="outline" onClick={() => check.mutate(proposal.id)}>Check status</Button></p>}</div>}
  </section>
  return <details className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="Revise saved day with AI">
    <summary className="cursor-pointer font-bold text-slate-900">Change times or order with AI</summary>
    <p className="mt-3 text-sm text-slate-600">Reorder, retime, shorten, or remove existing mapped stops. To add a new place, ask Guide to find verified options. Review exact changes before confirming.</p>
    <label className="mt-3 block text-sm font-medium">Requested change<textarea aria-label="Saved day change request" className="mt-1 min-h-20 w-full rounded-md border bg-white p-3" maxLength={1000} value={request} onChange={event => setRequest(event.target.value)} placeholder="Move the museum to the afternoon and shorten the park visit" /></label>
    {fixedStops.length > 0 && <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p>User-reported fixed stops: {fixedStops.join(', ')}. They stay at their current times unless you choose otherwise.</p><label className="mt-2 flex items-start gap-2"><input type="checkbox" checked={allowFixedChanges} onChange={event => setAllowFixedChanges(event.target.checked)} />I choose to allow moving or removing a fixed stop in this proposed change.</label></div>}
    <div className="mt-3 grid gap-2 sm:grid-cols-2"><label className="text-sm">Pace<select aria-label="Saved day pace" className="mt-1 min-h-11 w-full rounded-md border bg-white p-2" value={pace} onChange={event => setPace(event.target.value as typeof pace)}><option value="relaxed">Relaxed · up to 2 stops</option><option value="balanced">Balanced · up to 3 stops</option><option value="active">Active · up to 4 stops</option><option value="full">Full day · up to 5 stops</option></select></label><label className="flex items-center gap-2 self-end rounded-md border bg-white p-3 text-sm"><input type="checkbox" checked={foodStop} onChange={event => setFoodStop(event.target.checked)} />Keep a food stop</label><label className="text-sm">Start time<input aria-label="Saved day start time" type="time" className="mt-1 min-h-11 w-full rounded-md border bg-white p-2" value={startTime} onChange={event => setStartTime(event.target.value)} /></label><label className="text-sm">End time<input aria-label="Saved day end time" type="time" className="mt-1 min-h-11 w-full rounded-md border bg-white p-2" value={endTime} onChange={event => setEndTime(event.target.value)} /></label><label className="text-sm">Maximum walking km<input aria-label="Saved day maximum walking km" type="number" min="0.1" max="30" step="0.1" className="mt-1 min-h-11 w-full rounded-md border bg-white p-2" value={maxWalkingKm ?? ''} onChange={event => setMaxWalkingKm(event.target.value ? Number(event.target.value) : null)} /></label><label className="text-sm">Maximum between stops, meters<input aria-label="Saved day maximum between stops" type="number" min="1" max="10000" className="mt-1 min-h-11 w-full rounded-md border bg-white p-2" value={maxLegMeters ?? ''} onChange={event => setMaxLegMeters(event.target.value ? Number(event.target.value) : null)} /></label></div>
    {adding && <p role="status" className="mt-3 text-sm text-teal-900">Adding a new stop needs place discovery. Guide can show nearby verified options; menus such as pasta are not verified.</p>}
    <Button type="button" className="mt-3" disabled={request.trim().length < 3 || prepare.isPending || apply.isPending || (adding && !onAddRequest)} onClick={() => { if (adding) { onAddRequest?.(request.trim()); return } setProposal(null); forgetProposal(session.user.id, 'day-revision'); prepare.mutate(request.trim()) }}>{adding ? 'Find places in Guide' : prepare.isPending ? 'Preparing…' : 'Preview saved-day changes'}</Button>
    {prepare.isError && <p role="alert" className="mt-2 text-sm text-red-700">{prepare.error.message} Your trip is unchanged.</p>}
    {proposal && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p className="font-bold">Pending revision · not saved</p>{proposal.changes?.length ? <ul className="mt-2 list-disc pl-5">{proposal.changes.map(change => <li key={change}>{change}</li>)}</ul> : null}<ol className="mt-2 list-decimal pl-5">{proposal.items.map(item => <li key={item.item_id}>{item.start_time} · {item.name} · {item.duration_minutes} min</li>)}</ol>{proposal.removed?.length ? <p className="mt-2 font-medium text-amber-950">Will remove: {proposal.removed.join(', ')}</p> : null}{proposal.fixed_changes?.length ? <p className="mt-2 font-semibold text-amber-950">Fixed stops changed by your choice: {proposal.fixed_changes.join(', ')}</p> : null}{proposal.route && <p className="mt-2">Mapbox walking route: {(proposal.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(proposal.route.durationSeconds / 60)} min</p>}{!proposal.route && <p className="mt-2">Walking route unavailable. Check travel time before confirming.</p>}{proposal.schedule_review && <p className="mt-2">{proposal.schedule_review.note}</p>}<p className="mt-2 text-xs">Visit durations are suggestions. Opening hours and bookings have not been verified. {expired ? 'This revision has expired.' : `Available until ${new Date(proposal.expires_at).toLocaleString()}.`}</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" disabled={apply.isPending || expired || proposal.status === 'applied' || proposal.items.some(item => item.name === 'Stop unavailable')} onClick={() => apply.mutate(proposal.id)}>{apply.isPending ? 'Saving…' : 'Confirm exact changes'}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { forgetProposal(session.user.id, 'day-revision'); setProposal(null) }}>Discard</Button></div>{apply.isError && <div role="alert" className="mt-2 text-red-700">{apply.error.message} Check the saved result before preparing another change. <Button type="button" size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate(proposal.id)}>Check status</Button></div>}{check.isError && <p role="alert" className="mt-2 text-red-700">Could not check status. Try again.</p>}</div>}
  </details>
}
