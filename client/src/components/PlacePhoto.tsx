import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { googlePhotosEnabled } from '../lib/google-photo-config'
import { GooglePlacePhoto } from './GooglePlacePhoto'
import { TravelIllustration } from './TravelIllustration'
import { useUiCopy } from '../lib/ui-copy'

interface PlaceImage { url: string; alt: string; credit: string; sourceUrl: string; creditUrl: string; label: string; sourceName?: string; license?: string; licenseUrl?: string }

export function PlacePhoto({ session, placeId, tripId, name, className = '', variant = 'photo' }: { session: Session; name: string; className?: string; variant?: 'photo' | 'thumbnail' | 'credits' } & ({ placeId: string; tripId?: never } | { tripId: string; placeId?: never })) {
  const element = useRef<HTMLDivElement | HTMLSpanElement | null>(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  const [googleFailed, setGoogleFailed] = useState(false)
  const [photosOpen, setPhotosOpen] = useState(false)
  const text = useUiCopy()
  useEffect(() => setGoogleFailed(false), [placeId])
  useEffect(() => setFailed(false), [placeId, tripId])
  useEffect(() => {
    if (!element.current) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true) }, { rootMargin: '200px' })
    observer.observe(element.current); return () => observer.disconnect()
  }, [])
  const useGoogle = googlePhotosEnabled && Boolean(placeId) && variant === 'photo'
  const google = useQuery({ queryKey: ['google-photo-place', session.user.id, placeId], queryFn: ({ signal }) => authenticatedRequest<{ googlePlaceId: string | null }>(session, `/api/places/${encodeURIComponent(placeId!)}/google-photo`, { signal }), enabled: useGoogle && visible, staleTime: 24 * 60 * 60 * 1000, retry: false })
  const googlePlaceId = !googleFailed && useGoogle ? google.data?.googlePlaceId : null
  const query = useQuery({ queryKey: [tripId ? 'pexels-trip-photo' : 'place-photo-fallback-v2', session.user.id, tripId ?? placeId, ...(tripId ? [name] : [])], queryFn: ({ signal }) => authenticatedRequest<{ image: PlaceImage | null }>(session, tripId ? `/api/trips/${encodeURIComponent(tripId)}/image` : `/api/places/${encodeURIComponent(placeId!)}/image`, { signal }), enabled: (!(googlePhotosEnabled && placeId && variant === 'credits') || photosOpen) && (visible || variant === 'credits') && (!useGoogle || googleFailed || google.isError || (google.isSuccess && !googlePlaceId)), staleTime: 60 * 60 * 1000, retry: false })
  const image = failed ? null : query.data?.image
  if (googlePhotosEnabled && placeId && variant === 'credits') return <details className="text-xs text-slate-600" onToggle={event => setPhotosOpen(event.currentTarget.open)}><summary className="cursor-pointer py-2">{text('Photos')}</summary>{photosOpen && <>{image && <p className="mb-2 text-[10px]">{text(image.label)} ? <a className="underline" href={image.creditUrl} target="_blank" rel="noopener noreferrer">{image.credit}</a> ? <a className="underline" href={image.sourceUrl} target="_blank" rel="noopener noreferrer">{image.sourceName ?? 'Pexels'}</a>{image.licenseUrl && <> ? <a className="underline" href={image.licenseUrl} target="_blank" rel="noopener noreferrer">{image.license}</a></>}</p>}<PlacePhoto session={session} placeId={placeId} name={name} className="h-40" /></>}</details>
  if (googlePlaceId) return <figure aria-label={`${text('Photos of')} ${name}`} className="min-w-0"><GooglePlacePhoto placeId={googlePlaceId} onError={() => setGoogleFailed(true)} /></figure>
  if (variant === 'credits') return image ? <details className="text-[10px] text-slate-500"><summary className="cursor-pointer py-1">{text('Photo credits')}</summary><p className="break-words">{text(image.label)} · {text('Photo by')} <a href={image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.credit}</a> {text('on')} <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.sourceName ?? 'Pexels'}</a>{image.licenseUrl && <> · <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.license}</a></>}</p></details> : null
  if (variant === 'thumbnail') return <span ref={node => { element.current = node }} className={`relative block overflow-hidden bg-teal-50 ${className}`} title={image ? `${text(image.label)} · ${image.credit} / ${image.sourceName ?? 'Pexels'}` : text('Travel illustration')}>
    {image ? <img src={image.url} alt={image.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailed(true)} /> : <TravelIllustration />}
  </span>
  return <figure aria-label={`${text('Photo for')} ${name}`} className="min-w-0">
    <div ref={node => { element.current = node }} className={`relative overflow-hidden bg-gradient-to-br from-sky-50 via-teal-100 to-emerald-50 ${className}`}>
      {image ? <img src={image.url} alt={image.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailed(true)} /> : <div className="relative h-full min-h-24"><TravelIllustration /></div>}
    </div>
    {image && <figcaption className="px-1 py-1 text-[10px] leading-relaxed text-slate-500">
      <details><summary className="cursor-pointer">{text('Photo credits')}</summary><p className="break-words">{text(image.label)} · {text('Photo by')} <a href={image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.credit}</a> {text('on')} <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.sourceName ?? 'Pexels'}</a>{image.licenseUrl && <> · <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.license}</a></>}</p></details>
    </figcaption>}
  </figure>
}
