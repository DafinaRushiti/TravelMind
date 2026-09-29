import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'

interface PlaceImage { url: string; alt: string; credit: string; sourceUrl: string; creditUrl: string; label: string }

export function PlacePhoto({ session, placeId, tripId, name, className = '', variant = 'photo' }: { session: Session; name: string; className?: string; variant?: 'photo' | 'thumbnail' | 'credits' } & ({ placeId: string; tripId?: never } | { tripId: string; placeId?: never })) {
  const element = useRef<HTMLDivElement | HTMLSpanElement | null>(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [placeId, tripId])
  useEffect(() => {
    if (!element.current) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true) }, { rootMargin: '200px' })
    observer.observe(element.current); return () => observer.disconnect()
  }, [])
  const query = useQuery({ queryKey: [tripId ? 'pexels-trip-photo' : 'pexels-place-photo', session.user.id, tripId ?? placeId, ...(tripId ? [name] : [])], queryFn: ({ signal }) => authenticatedRequest<{ image: PlaceImage | null }>(session, tripId ? `/api/trips/${encodeURIComponent(tripId)}/image` : `/api/places/${encodeURIComponent(placeId!)}/image`, { signal }), enabled: visible || variant === 'credits', staleTime: 60 * 60 * 1000, retry: false })
  const image = failed ? null : query.data?.image
  if (variant === 'credits') return image ? <details className="text-[10px] text-slate-500"><summary className="cursor-pointer py-1">Photo credits</summary><p className="break-words">{image.label} ? Photo by <a href={image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.credit}</a> on <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">Pexels</a></p></details> : null
  if (variant === 'thumbnail') return <span ref={node => { element.current = node }} className={`relative block overflow-hidden bg-teal-50 ${className}`} title={image ? `${image.label} ? ${image.credit} / Pexels` : 'Photo unavailable'}>
    {image ? <img src={image.url} alt={image.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailed(true)} /> : <span className="grid h-full place-items-center text-teal-700" aria-label={`Photo unavailable for ${name}`}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg></span>}
  </span>
  return <figure aria-label={`Travel photo for ${name}`} className="min-w-0">
    <div ref={node => { element.current = node }} className={`relative overflow-hidden bg-gradient-to-br from-sky-50 via-teal-100 to-emerald-50 ${className}`}>
      {image ? <img src={image.url} alt={image.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailed(true)} /> : <div className="grid h-full min-h-24 place-items-center p-3 text-center text-xs font-medium text-teal-900"><div>{query.isPending && visible ? 'Finding a travel photo?' : 'Photo unavailable'}{(query.isError || failed) && <button type="button" className="ml-2 underline" onClick={() => { setFailed(false); if (query.isError) void query.refetch() }}>Retry photo</button>}</div></div>}
    </div>
    {image && <figcaption className="px-1 py-1 text-[10px] leading-relaxed text-slate-500">
      <details><summary className="cursor-pointer">Photo credits</summary><p className="break-words">{image.label} ? Photo by <a href={image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.credit}</a> on <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">Pexels</a></p></details>
    </figcaption>}
  </figure>
}
