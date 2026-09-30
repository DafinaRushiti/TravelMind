import { lazy, Suspense, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'
import type { MapRoute } from './MapboxMap'
import { useUiCopy } from '../lib/ui-copy'

const MapboxMap = lazy(() => import('./MapboxMap').then(module => ({ default: module.MapboxMap })))

type Position = { latitude: number; longitude: number }
type Directions = { distanceMeters: number; durationSeconds: number; geometry: MapRoute; steps: { instruction: string; distanceMeters: number; durationSeconds: number }[] }

export function WalkingDirections({ session, tripId, dayId, target, onBack }: {
  session: Session; tripId: string; dayId: string;
  target: { id: string; name: string; latitude: number; longitude: number }; onBack: () => void
}) {
  const text = useUiCopy()
  const [position, setPosition] = useState<Position | null>(null)
  const [locationError, setLocationError] = useState('')
  const [locating, setLocating] = useState(false)
  const route = useMutation({
    mutationFn: (start: Position) => authenticatedRequest<{ directions: Directions }>(session, `/api/trips/${tripId}/days/${dayId}/directions`, {
      method: 'POST', body: JSON.stringify({ target_item_id: target.id, position: start }),
    }),
  })
  function locate() {
    if (!navigator.geolocation) { setLocationError(text('Location is unavailable in this browser.')); return }
    route.reset(); setPosition(null); setLocating(true); setLocationError('')
    navigator.geolocation.getCurrentPosition(result => {
      const start = { latitude: result.coords.latitude, longitude: result.coords.longitude }
      setPosition(start); setLocating(false); route.mutate(start)
    }, error => {
      setLocating(false)
      setLocationError(text(error.code === 1 ? 'Location permission was denied. Allow location access to see directions from where you are.' : 'Your location could not be found. Try again when GPS or network location is available.'))
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 })
  }
  const directions = route.data?.directions
  const external = `https://www.google.com/maps/dir/?api=1&destination=${target.latitude}%2C${target.longitude}&travelmode=walking`
  return <section aria-label={text('Walking directions')} className="overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-sm">
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-bold text-slate-950">{text('Walk to')} {target.name}</h2><p className="text-sm text-slate-600">{text('Directions from your current position via Mapbox')}</p></div><Button type="button" variant="outline" size="sm" onClick={onBack}>{text('Day map')}</Button></div>
      <div className="flex flex-wrap gap-2"><Button type="button" disabled={locating || route.isPending} onClick={locate}>{text(locating ? 'Finding your location…' : directions ? 'Update from my location' : 'Use my location')}</Button><a href={external} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-teal-900">{text('Open in maps app')}</a></div>
      <p className="text-xs text-slate-500">{text('Location is requested only when you tap the button. This is a route preview; check your surroundings as you walk.')}</p>
      {locationError && <p role="alert" className="text-sm text-red-700">{locationError}</p>}
      {route.isPending && <p role="status" className="text-sm text-slate-600">{text('Calculating your walking route…')}</p>}
      {route.isError && <p role="alert" className="text-sm text-red-700">{route.error.message}</p>}
      {directions && <p role="status" className="text-sm font-semibold text-teal-900">{(directions.distanceMeters / 1000).toFixed(1)} {text('km')} · {text('about')} {Math.max(1, Math.round(directions.durationSeconds / 60))} {text('min walking')}</p>}
    </div>
    {directions && position && <div className="h-[45dvh] min-h-64"><Suspense fallback={<p role="status" className="p-4">{text('Loading map…')}</p>}><MapboxMap center={[position.longitude, position.latitude]} places={[{ id: 'current-position', name: text('Your position'), ...position, kind: 'origin' }, { id: target.id, name: target.name, latitude: target.latitude, longitude: target.longitude, kind: 'finish' }]} selectedId={null} onSelect={() => undefined} onCenterChange={() => undefined} route={directions.geometry} /></Suspense></div>}
    {directions && <div className="p-4"><h3 className="font-semibold text-slate-950">{text('Walking steps')}</h3><ol className="mt-3 space-y-2">{directions.steps.map((step, index) => <li key={index} className="flex gap-3 rounded-lg bg-slate-50 p-3 text-sm"><span className="font-bold text-teal-800">{index + 1}.</span><span>{step.instruction}<span className="block text-xs text-slate-500">{Math.round(step.distanceMeters)} {text('m')}</span></span></li>)}</ol><p className="mt-3 text-xs text-slate-500">{text('Map and walking instructions: Mapbox. Location is not saved to your trip.')}</p></div>}
  </section>
}
