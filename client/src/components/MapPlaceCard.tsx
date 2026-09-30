import { TravelIllustration } from './TravelIllustration'
import type { Session } from '@supabase/supabase-js'
import { PlacePhoto } from './PlacePhoto'

export function MapPlaceCard({ session, name, placeId, address }: { session: Session; name: string; placeId?: string | null; address?: string | null }) {
  return <div className="w-52 max-w-full pt-2">
    <h3 className="mb-2 pr-3 text-sm font-bold">{name}</h3>
    {placeId ? <PlacePhoto session={session} placeId={placeId} name={name} className="h-32 rounded-lg" /> : <div className="relative h-32 overflow-hidden rounded-lg"><TravelIllustration /></div>}
    {address && <p className="mt-2 text-xs font-normal text-slate-600">{address}</p>}
  </div>
}
