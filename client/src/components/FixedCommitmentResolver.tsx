import type { TripBriefValue } from './TripBrief'
import type { DiscoveryPlace } from './TripPlaceDiscovery'

export type FixedChoice = { index: number; placeId: string; durationMinutes: number | null }

export function resolvedFixedStops(brief: TripBriefValue, places: DiscoveryPlace[], choices: FixedChoice[]) {
  const result = brief.commitments.map((commitment, index) => {
    const choice = choices.find(value => value.index === index)
    if (!commitment.date || !commitment.time || !commitment.place_name.trim() || !choice?.placeId || !choice.durationMinutes || !Number.isInteger(choice.durationMinutes) || choice.durationMinutes < 15 || choice.durationMinutes > 240 || !places.some(place => place.id === choice.placeId) || !brief.start_date || !brief.end_date || commitment.date < brief.start_date || commitment.date > brief.end_date) return null
    return { day_date: commitment.date, place_id: choice.placeId, start_time: commitment.time, duration_minutes: choice.durationMinutes }
  })
  if (result.some(value => value === null)) return null
  const resolved = result.filter((value): value is NonNullable<typeof value> => value !== null)
  if (new Set(resolved.map(value => value.place_id)).size !== resolved.length) return null
  return resolved
}

export function FixedCommitmentResolver({ brief, places, choices, onChange }: { brief: TripBriefValue; places: DiscoveryPlace[]; choices: FixedChoice[]; onChange: (choices: FixedChoice[]) => void }) {
  function update(index: number, change: Partial<FixedChoice>) {
    const previous = choices.find(value => value.index === index) ?? { index, placeId: '', durationMinutes: null }
    onChange([...choices.filter(value => value.index !== index), { ...previous, ...change }])
  }
  if (!brief.commitments.length) return null
  return <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Resolve fixed plans">
    <h3 className="font-bold text-amber-950">Resolve your fixed plans</h3>
    <p className="mt-1 text-sm text-amber-900">Correct dates and local times in the brief above. Include the real place in your preview, select it below, and add a visit duration. These are your reported plans, not verified bookings.</p>
    <div className="mt-3 space-y-3">{brief.commitments.map((commitment, index) => {
      const choice = choices.find(value => value.index === index)
      return <div key={index} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold">{commitment.place_name || `Fixed plan ${index + 1}`} · {commitment.date ?? 'Date needed'} · {commitment.time ?? 'Local time needed'}</p><div className="mt-2 grid gap-2 sm:grid-cols-2"><label>Verified place<select aria-label={`Fixed plan ${index + 1} verified place`} className="mt-1 min-h-11 w-full rounded-md border p-2" value={choice?.placeId ?? ''} onChange={event => update(index, { placeId: event.target.value })}><option value="">Choose an included place</option>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label><label>Visit duration, minutes<input aria-label={`Fixed plan ${index + 1} duration`} type="number" min={15} max={240} step={15} className="mt-1 min-h-11 w-full rounded-md border p-2" value={choice?.durationMinutes ?? ''} onChange={event => update(index, { durationMinutes: event.target.value ? Number(event.target.value) : null })} /></label></div></div>
    })}</div>
    {!resolvedFixedStops(brief, places, choices) && <p role="status" className="mt-3 text-sm font-medium text-amber-950">Resolve every fixed plan before generating or saving its day.</p>}
  </section>
}
