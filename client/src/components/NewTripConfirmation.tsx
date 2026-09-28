import { originRequest } from './NewTripOriginPicker'
import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { ApiRequestError, authenticatedRequest } from '../services/authenticated-api'
import type { DayPlanPreview } from './NewTripDayPreview'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'
import { forgetProposal, rememberProposal } from '../services/proposal-recovery'
import { useLanguage } from '../lib/language'

type Proposal = {
  origin?: import('./NewTripOriginPicker').DraftOrigin | null;
  id: string; title: string; destination_name: string; destination_country: string | null;
  start_date: string; end_date: string; day_date: string; expires_at: string;
  status: 'pending' | 'applied'; trip_id: string | null;
  operations: { placeId: string; name: string; startTime: string; durationMinutes: number }[];
  multi_day_operations?: { dayDate: string; placeId: string; name: string; startTime: string; durationMinutes: number }[] | null;
  fixed_commitments?: { dayDate: string; placeId: string; startTime: string; durationMinutes: number }[];
  schedule_reviews?: { day_date: string; status: 'feasible' | 'unverified'; note: string; totalWalkingMeters: number | null; totalWalkingMinutes: number | null }[];
}

export function NewTripConfirmation({ session, trip, dayPlan, dayPlans, onSaved, onEdit, autoPrepare = false }: { session: Session; trip: VerifiedTripPreview; dayPlan?: DayPlanPreview; dayPlans?: DayPlanPreview[]; onSaved: () => void; onEdit?: () => void; autoPrepare?: boolean }) {
  const { t, language } = useLanguage()
  const plans = dayPlans ?? (dayPlan ? [dayPlan] : [])
  const [acceptedWalkingLimits, setAcceptedWalkingLimits] = useState<Record<string, number>>({})
  const [updatedDistances, setUpdatedDistances] = useState<Record<string, number>>({})
  const measuredPlans = plans.map(plan => updatedDistances[plan.day_date] != null ? { ...plan, route: { ...plan.route!, distanceMeters: updatedDistances[plan.day_date] } } : plan)
  const walkingConflicts = measuredPlans.filter(plan => plan.route && plan.max_walking_km != null && plan.route.distanceMeters > plan.max_walking_km * 1000)
  const unresolvedWalking = walkingConflicts.some(plan => (acceptedWalkingLimits[plan.day_date] ?? plan.max_walking_km ?? 0) * 1000 < plan.route!.distanceMeters)
  const [title, setTitle] = useState(`${trip.destination.name} trip`)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [now, setNow] = useState(Date.now())
  const preparedAutomatically = useRef(false)
  useEffect(() => {
    if (!proposal || proposal.status !== 'pending') return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [proposal])
  const expired = proposal?.status === 'pending' && Date.parse(proposal.expires_at) <= now
  const create = useMutation({
    mutationFn: () => authenticatedRequest<{ proposal: Proposal }>(session, dayPlans ? '/api/ai/new-trip/multi-day-proposals' : '/api/ai/new-trip/proposals', {
      method: 'POST', body: JSON.stringify({ origin: originRequest(trip.origin), title: title.trim(), destination_id: trip.destination.id, destination_name: trip.destination.name,
        destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date,
        ...(dayPlans ? { days: plans.map(plan => ({ date: plan.day_date, max_walking_km: acceptedWalkingLimits[plan.day_date] ?? plan.max_walking_km ?? null, max_leg_meters: plan.max_leg_meters ?? null, items: plan.items.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) })), fixed_commitments: plans.flatMap(plan => plan.items.filter(item => item.is_fixed).map(item => ({ day_date: plan.day_date, place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes }))) }
          : { day_date: dayPlan?.day_date, items: dayPlan?.items.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) }) }),
    }),
    onError: error => {
      if (!(error instanceof ApiRequestError) || error.code !== 'WALKING_LIMIT_UNVERIFIED' || typeof error.details !== 'object' || error.details === null) return
      const details = error.details as { day_date?: unknown; distance_meters?: unknown }
      if (typeof details.day_date !== 'string' || typeof details.distance_meters !== 'number' || !Number.isFinite(details.distance_meters) || details.distance_meters <= 0) return
      if (!plans.some(plan => plan.day_date === details.day_date)) return
      setUpdatedDistances(previous => ({ ...previous, [details.day_date as string]: details.distance_meters as number }))
    },
    onSuccess: result => { setProposal(result.proposal); rememberProposal(session.user.id, { id: result.proposal.id, kind: 'new-trip' }) },
  })
  useEffect(() => {
    if (!autoPrepare || preparedAutomatically.current || unresolvedWalking) return
    preparedAutomatically.current = true
    create.mutate()
  // The exact plan is fixed by the mounted component key; run once for this snapshot.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrepare, unresolvedWalking])
  const apply = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: { id: string; status: 'applied'; trip_id: string } }>(session, `/api/ai/new-trip/proposals/${id}/apply`, { method: 'POST' }),
    onSuccess: result => { setProposal(previous => previous ? { ...previous, status: 'applied', trip_id: result.proposal.trip_id } : previous); forgetProposal(session.user.id, 'new-trip'); onSaved() },
  })
  const check = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: Proposal }>(session, `/api/ai/new-trip/proposals/${id}`),
    onSuccess: result => { setProposal(result.proposal); if (result.proposal.status === 'applied') { forgetProposal(session.user.id, 'new-trip'); onSaved() } },
  })
  return <section className="travelmind-reveal mt-4 rounded-xl border border-teal-200 bg-white p-4" aria-label="Confirm new trip">
    <h3 className="font-bold text-slate-950">{t('reviewBeforeSaving')}</h3>
    {!proposal && walkingConflicts.map(plan => {
      const distance = Math.ceil(plan.route!.distanceMeters / 100) / 10
      const accepted = acceptedWalkingLimits[plan.day_date]
      const acceptedEnough = accepted != null && accepted * 1000 >= plan.route!.distanceMeters
      return <div key={plan.day_date} role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        <p>{t('routeLimit').replace('{date}', plan.day_date).replace('{distance}', distance.toFixed(1)).replace('{limit}', String(plan.max_walking_km))}</p>
        {acceptedEnough ? <p className="mt-2">{t('acceptedLimit').replace('{distance}', accepted.toFixed(1))}</p> : <><p className="mt-2">{t('keepOrEdit')}</p><div className="mt-2 flex flex-wrap gap-2"><Button type="button" size="sm" disabled={distance > 30} onClick={() => { setAcceptedWalkingLimits(previous => ({ ...previous, [plan.day_date]: distance })); create.reset() }}>{t('allowDistance').replace('{distance}', distance.toFixed(1)).replace('{date}', plan.day_date)}</Button>{onEdit && <Button type="button" size="sm" variant="outline" onClick={onEdit}>{t('editStopsPlan')}</Button>}</div></>}
      </div>
    })}
    {!proposal && <><p className="mt-1 text-sm text-slate-600">{t('preparingSnapshot')}</p><label className="mt-3 block text-sm font-medium text-slate-800">{t('tripName')}<input aria-label="New trip name" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 px-3" maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label><Button type="button" className="mt-3" disabled={!title.trim() || create.isPending || unresolvedWalking} onClick={() => create.mutate()}>{create.isPending ? t('preparingReview') : t('prepareReview')}</Button>{create.isError && <p role="alert" className="mt-2 text-sm text-red-700">{create.error.message}</p>}</>}
    {proposal && <div className="mt-3 rounded-xl bg-sky-50 p-4">
      <p className="font-semibold text-slate-950">{proposal.title}</p>
      <p className="text-sm text-slate-700">{proposal.destination_name} · {proposal.start_date}–{proposal.end_date}</p>
      <p className="mt-2 text-sm font-medium text-teal-900">{proposal.origin ? `${t('startEachDay').replace('{name}', proposal.origin.name).replace('{address}', proposal.origin.address ?? '')} ${proposal.origin.return_to_origin ? t('returnHere') : t('finishLast')}` : t('noStart')}</p>
      <p className="mt-2 text-sm font-medium text-slate-900">{t('exactStops')}</p>
      <ol className="mt-2 space-y-1 text-sm text-slate-700">{(proposal.multi_day_operations ?? proposal.operations.map(item => ({ ...item, dayDate: proposal.day_date }))).map(item => <li key={`${item.dayDate}:${item.placeId}`}>{item.dayDate} · {item.startTime} · {item.name} · {item.durationMinutes} min {proposal.fixed_commitments?.some(fixed => fixed.dayDate === item.dayDate && fixed.placeId === item.placeId) ? `· ${t('fixedUnverified')}` : t('suggested')}</li>)}</ol>
      {proposal.schedule_reviews?.map(review => <p key={review.day_date} className="mt-2 text-xs text-slate-700">{review.day_date}: {review.note}{review.totalWalkingMeters !== null ? ` Mapbox: ${(review.totalWalkingMeters / 1000).toFixed(1)} km, ${review.totalWalkingMinutes} ${t('walkingMinutes')}.` : ''}</p>)}
      {proposal.status === 'pending' ? <>
        <p className="mt-3 text-xs text-slate-600">{t('proposalExpires').replace('{time}', new Date(proposal.expires_at).toLocaleTimeString(language))}</p>
        {expired && <p role="status" className="mt-2 text-sm text-amber-900">{t('reviewExpired')}</p>}
        <div className="mt-3 flex flex-wrap gap-2"><Button type="button" disabled={apply.isPending || expired} onClick={() => apply.mutate(proposal.id)}>{apply.isPending ? t('creatingTrip') : t('confirmTrip')}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { forgetProposal(session.user.id, 'new-trip'); setProposal(null); apply.reset(); check.reset() }}>{expired ? t('prepareNewReview') : t('discardReview')}</Button></div>
        {!expired && <p className="mt-2 text-xs text-slate-600">{t('discardExplanation')}</p>}
        {apply.isError && <div role="alert" className="mt-2 text-sm text-red-700"><p>{apply.error.message} {t('uncertainSave')}</p><Button type="button" size="sm" variant="outline" className="mt-2" disabled={check.isPending} onClick={() => check.mutate(proposal.id)}>{t('checkSave')}</Button></div>}
        {expired && !apply.isError && <Button type="button" size="sm" variant="outline" className="mt-2" disabled={check.isPending} onClick={() => check.mutate(proposal.id)}>{t('checkSave')}</Button>}
        {check.isError && <p role="alert" className="mt-2 text-sm text-red-700">{check.error.message} {t('freshReview')}</p>}
      </> : <p role="status" className="mt-3 text-sm font-medium text-teal-900">{t('tripSaved')} {proposal.trip_id && <Link className="underline" to={`/trips/${proposal.trip_id}`}>{t('openTrip')}</Link>}</p>}
    </div>}
  </section>
}
