export type WalkingLegData = { distanceMeters: number; durationSeconds: number }
export type WalkingRouteData = WalkingLegData & { legs: WalkingLegData[]; stopIds: string[]; provider: 'Mapbox' }
export type WalkingOrigin = { name: string; latitude: number; longitude: number; return_to_origin?: boolean }

/** stopIds excludes the origin; legs follows every actual route waypoint. */
export function findWalkingLeg(route: WalkingRouteData | null | undefined, origin: WalkingOrigin | null | undefined, from: string | 'origin', to: string | 'origin'): WalkingLegData | undefined {
  if (!route) return undefined
  const waypoints = [...(origin ? ['origin'] : []), ...route.stopIds, ...(origin?.return_to_origin ? ['origin'] : [])]
  const index = waypoints.findIndex((id, index) => id === from && waypoints[index + 1] === to)
  return index >= 0 ? route.legs[index] : undefined
}

export function WalkingLeg({ leg, label, missingLocation, loading, failed, onRetry }: { leg?: WalkingLegData; label?: string; missingLocation: boolean; loading: boolean; failed: boolean; onRetry: () => void }) {
  const text = useUiCopy()
  return <div className="ml-6 border-l border-dashed border-teal-200 px-4 py-2 text-xs text-teal-800" aria-label={label ?? text('Walk between stops')}>
    {label && <p className="font-semibold">{label}</p>}
    {missingLocation ? <p>{text('Walking unavailable: a stop has no mapped location.')}</p> : loading ? <p role="status">{text('Calculating walk…')}</p> : failed ? <p>{text('Walking unavailable.')} <button type="button" className="underline" onClick={onRetry}>{text('Retry route')}</button></p> : leg ? <p>{text('Walk')} {Math.ceil(leg.durationSeconds / 60)} {text('min')} · {(leg.distanceMeters / 1000).toFixed(1)} {text('km')} <span className="text-slate-500">{text('via Mapbox')}</span></p> : <p>{text('Walking route unavailable for this connection.')}</p>}
  </div>
}
import { useUiCopy } from '../lib/ui-copy'
