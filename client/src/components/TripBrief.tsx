import { Button } from './ui/button'

export type TripBriefValue = {
  destination: string | null
  start_date: string | null
  end_date: string | null
  selected_day: string | null
  duration_days?: number | null
  proposed_end_date?: string | null
  interests: string[]
  pace: 'relaxed' | 'balanced' | 'packed' | null
  commitments: { date: string | null; time: string | null; place_name: string }[]
}

export function TripBrief({ value, onChange, onDiscard }: { value: TripBriefValue; onChange: (value: TripBriefValue) => void; onDiscard: () => void }) {
  const changeCommitment = (index: number, change: Partial<TripBriefValue['commitments'][number]>) => onChange({ ...value, commitments: value.commitments.map((item, position) => position === index ? { ...item, ...change } : item) })
  return <div className="mt-4 space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4" aria-label="Editable trip brief">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-950">Your trip brief</h3><span className="rounded-full bg-white px-2 py-1 text-xs font-medium text-teal-900">Preview only · not saved</span></div>
    <p className="text-xs text-slate-600">Review and correct what AI understood, then verify the city and local timezone below.</p>
    <label className="block text-sm font-medium text-slate-800">Destination<input aria-label="Brief destination" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={value.destination ?? ''} onChange={event => onChange({ ...value, destination: event.target.value || null })} placeholder="Which city?" /></label>
    <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-800">Arrival date<input aria-label="Brief arrival date" type="date" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={value.start_date ?? ''} onChange={event => { const start_date = event.target.value || null; onChange({ ...value, start_date, selected_day: value.selected_day && start_date && value.selected_day >= start_date ? value.selected_day : null }) }} /></label><label className="block text-sm font-medium text-slate-800">Departure date<input aria-label="Brief departure date" type="date" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={value.end_date ?? ''} onChange={event => { const end_date = event.target.value || null; onChange({ ...value, end_date, selected_day: value.selected_day && end_date && value.selected_day <= end_date ? value.selected_day : null }) }} /></label></div>
    <label className="block text-sm font-medium text-slate-800">Day to plan first (optional)<input aria-label="Brief selected day" type="date" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" min={value.start_date ?? undefined} max={value.end_date ?? undefined} disabled={!value.start_date || !value.end_date || value.end_date < value.start_date} value={value.selected_day ?? ''} onChange={event => onChange({ ...value, selected_day: event.target.value || null })} /></label>
    <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-800">Interests<input aria-label="Brief interests" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={value.interests.join(', ')} onChange={event => onChange({ ...value, interests: event.target.value.split(',').map(part => part.trim()).filter(Boolean) })} placeholder="Art, food, nature" /></label><label className="block text-sm font-medium text-slate-800">Pace<select aria-label="Brief pace" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={value.pace ?? ''} onChange={event => onChange({ ...value, pace: (event.target.value || null) as TripBriefValue['pace'] })}><option value="">Not specified</option><option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="packed">Packed</option></select></label></div>
    {value.commitments.map((item, index) => <div key={index} className="rounded-lg border border-slate-200 bg-white p-3"><p className="mb-2 text-xs font-bold text-slate-700">Fixed plan {index + 1}</p><div className="grid gap-2 sm:grid-cols-2"><input aria-label={`Fixed plan ${index + 1} date`} type="date" className="min-h-11 rounded-md border border-slate-200 px-3" value={item.date ?? ''} onChange={event => changeCommitment(index, { date: event.target.value || null })} /><input aria-label={`Fixed plan ${index + 1} time`} type="time" className="min-h-11 rounded-md border border-slate-200 px-3" value={item.time ?? ''} onChange={event => changeCommitment(index, { time: event.target.value || null })} /></div><input aria-label={`Fixed plan ${index + 1} place`} className="mt-2 min-h-11 w-full rounded-md border border-slate-200 px-3" value={item.place_name} onChange={event => changeCommitment(index, { place_name: event.target.value })} /><Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => onChange({ ...value, commitments: value.commitments.filter((_, position) => position !== index) })}>Remove fixed plan</Button></div>)}
    <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...value, commitments: [...value.commitments, { date: null, time: null, place_name: '' }] })}>Add fixed plan</Button>
    {(!value.destination || !value.start_date || !value.end_date) && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Which destination and exact dates, including the year?</p>}
    {value.start_date && value.end_date && value.end_date < value.start_date && <p role="alert" className="text-sm text-red-700">Departure must be on or after arrival.</p>}
    <p className="text-xs text-slate-600">Fixed plans are your reports, not verified bookings. Resolve each plan to a verified place and duration below; it is saved as a fixed stop only after final confirmation.</p>
    <Button type="button" variant="outline" onClick={onDiscard}>Discard brief</Button>
  </div>
}
