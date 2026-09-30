import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { useUiCopy } from '../lib/ui-copy'

type Review = { trip_id: string; expected_revision: number; date: string; old_end_date: string; end_date: string; extend: boolean }
export function TripDayReview({ session, tripId, initialDate, onSaved, onCancel, onBusy }: { session: Session; tripId: string; initialDate: string; onSaved: (id: string) => void; onCancel: () => void; onBusy?: (busy: boolean) => void }) {
  const text = useUiCopy()
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; onBusy?.(false) } }, [onBusy])
  const [date, setDate] = useState(initialDate)
  const [snapshot, setSnapshot] = useState<Review | null>(null)
  const review = useMutation({ mutationFn: () => authenticatedRequest<{ review: Review }>(session, `/api/trips/${tripId}/day-review`, { method: 'POST', body: JSON.stringify({ date }) }), onSuccess: result => setSnapshot(result.review) })
  const save = useMutation({ mutationFn: (value: Review) => authenticatedRequest<{ day: { id: string } }>(session, `/api/trips/${tripId}/reviewed-days`, { method: 'POST', body: JSON.stringify({ date: value.date, expected_revision: value.expected_revision, extend: value.extend }) }), onMutate: () => onBusy?.(true), onSuccess: result => { if (mounted.current) onSaved(result.day.id) }, onSettled: () => { if (mounted.current) onBusy?.(false) } })
  return <section aria-label={text('Review trip day')} className="space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-3">
    <h3 className="font-semibold">{text('Add a trip day')}</h3>
    <p className="text-sm">{text('Choose its exact date. New days start empty; planning places is a separate step.')}</p>
    <label className="block text-sm">{text('New day date')}<Input type="date" value={date} disabled={review.isPending || save.isPending || save.isError} onChange={event => { setDate(event.target.value); setSnapshot(null); review.reset(); save.reset() }} /></label>
    {!snapshot && <Button type="button" disabled={!date || review.isPending} onClick={() => review.mutate()}>{text(review.isPending ? 'Checking dates…' : 'Review day')}</Button>}
    {snapshot && <><p className="text-sm">{snapshot.extend ? `${text('Extend the trip end from')} ${snapshot.old_end_date} ${text('to')} ${snapshot.end_date} ${text('and add an empty day on')} ${snapshot.date}.` : `${text('Add an empty day on')} ${snapshot.date}. ${text('Trip dates stay the same.')}`} {text('Existing visits and journey progress stay unchanged.')}</p><Button type="button" disabled={save.isPending || save.isError} onClick={() => save.mutate(snapshot)}>{text(save.isPending ? 'Saving…' : 'Confirm day change')}</Button></>}
    {(review.isError || save.isError) && <p role="alert" className="text-sm text-red-700">{review.error?.message ?? save.error?.message} {text('Check Plan for the date before reviewing again; the result may already exist.')}</p>}
    {save.isError && <a className="block text-sm underline" href={`/ai-guide?trip=${tripId}&view=plan`}>{text('Check saved days in Plan')}</a>}
    <Button type="button" variant="ghost" disabled={save.isPending || save.isError} onClick={onCancel}>{text('Cancel day change')}</Button>
  </section>
}
