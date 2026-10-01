import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'
import { PlacePhoto } from './PlacePhoto'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { useLanguage, type TranslationKey } from '../lib/language'

export type DiscoveryPlace = { id: string; name: string; originalName?: string | null; latitude: number; longitude: number; category: string; address: string | null; provider: 'Geoapify'; attribution: string }
type Category = 'sights' | 'restaurants' | 'cafes' | 'parks' | 'shopping' | 'museums' | 'beaches'
const categories: Category[] = ['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches']

export function TripPlaceDiscovery({ session, preview, included, onInclude, onView, onOptions }: {
  session: Session; preview: VerifiedTripPreview; included: DiscoveryPlace[];
  onInclude: (place: DiscoveryPlace) => void; onView: (place: DiscoveryPlace) => void; onOptions: (places: DiscoveryPlace[]) => void
}) {
  const [category, setCategory] = useState<Category>('sights')
  const { t } = useLanguage()
  const [offset, setOffset] = useState(0)
  const discover = useMutation({
    mutationFn: (next: Category) => authenticatedRequest<{ places: DiscoveryPlace[] }>(session, '/api/places/discover', {
      method: 'POST', body: JSON.stringify({
        destination_id: preview.destination.id, destination_name: preview.destination.name,
        destination_country: preview.destination.country, start_date: preview.days[0].date,
        end_date: preview.days[preview.days.length - 1].date, category: next,
      }),
    }),
    onSuccess: result => { setOffset(0); onOptions(result.places) },
  })
  const available = (discover.data?.places ?? []).filter(place => !included.some(item => item.id === place.id))
  const visible = available.slice(offset, offset + 3)
  return <section className="mt-4 rounded-xl border border-teal-200 bg-teal-50/40 p-4" aria-label="Discover places for this trip">
    <h3 className="font-bold text-slate-950">{t('choosePlacesFor').replace('{city}', preview.destination.name)}</h3>
    <p className="mt-1 text-sm text-slate-600">{t('discoveryIntro')}</p>
    <div className="mt-3 flex flex-wrap gap-2" aria-label={t('placeCategories')}>{categories.map(value => <Button key={value} type="button" size="sm" variant={category === value ? 'secondary' : 'outline'} aria-pressed={category === value} disabled={discover.isPending} onClick={() => { setCategory(value); setOffset(0); onOptions([]); discover.mutate(value) }}>{t(value as TranslationKey)}</Button>)}</div>
    {!discover.data && <Button type="button" className="mt-3" disabled={discover.isPending} onClick={() => discover.mutate(category)}>{discover.isPending ? t('findingPlaces') : t('findPlaces')}</Button>}
    {discover.isPending && <p role="status" className="mt-3 text-sm text-slate-600">{t('findingVerified')}</p>}
    {discover.isError && <p role="alert" className="mt-3 text-sm text-red-700">{discover.error.message} <Button size="sm" variant="outline" onClick={() => discover.mutate(category)}>{t('tryAgain')}</Button></p>}
    {discover.isSuccess && !available.length && <p className="mt-3 text-sm text-slate-600">{t('noMorePlaces').replace('{category}', t(category as TranslationKey))}</p>}
    {!discover.isPending && visible.length > 0 && <div className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible xl:grid-cols-3">{visible.map(place => <article key={place.id} className="min-w-[min(80vw,16rem)] snap-start rounded-xl border border-slate-200 bg-white p-2 sm:min-w-0"><PlacePhoto session={session} placeId={place.id} name={place.name} className="mb-2 h-20 rounded-lg" /><p className="font-semibold text-slate-950">{place.name}</p>{place.originalName && <p className="text-xs text-slate-500">{place.originalName}</p>}<p className="line-clamp-2 text-xs text-slate-600">{place.address ?? t('addressUnavailable')}</p><p className="mt-1 text-xs text-slate-500">{place.attribution}</p><div className="mt-2 flex flex-wrap gap-1"><Button type="button" size="sm" onClick={() => onInclude(place)}>{t('includePreview')}</Button><Button type="button" size="sm" variant="outline" onClick={() => onView(place)}>{t('viewOnMap')}</Button></div></article>)}</div>}
    {available.length > 3 && <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setOffset(current => current + 3 >= available.length ? 0 : current + 3)}>{t('showAnother')}</Button>}
    {included.length > 0 && <p role="status" className="mt-3 text-sm font-medium text-teal-900">{included.length === 1 ? t('includedOne') : t('includedCount').replace('{count}', String(included.length))}</p>}
  </section>
}
