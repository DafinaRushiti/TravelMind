import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'

interface PlaceImage { url: string; alt: string; credit: string; sourceUrl: string; creditUrl: string; label: string }

export function PlacePhoto({ session, placeId, tripId, name, className = '' }: { session: Session; name: string; className?: string } & ({ placeId: string; tripId?: never } | { tripId: string; placeId?: never })) {
  const element = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [placeId, tripId])
  useEffect(() => {
    if (!element.current) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true) }, { rootMargin: '200px' })
    observer.observe(element.current); return () => observer.disconnect()
  }, [])
  const query = useQuery({ queryKey: [tripId ? 'pexels-trip-photo' : 'pexels-place-photo', session.user.id, tripId ?? placeId, ...(tripId ? [name] : [])], queryFn: ({ signal }) => authenticatedRequest<{ image: PlaceImage | null }>(session, tripId ? `/api/trips/${encodeURIComponent(tripId)}/image` : `/api/places/${encodeURIComponent(placeId!)}/image`, { signal }), enabled: visible, staleTime: 60 * 60 * 1000, retry: false })
  const image = failed ? null : query.data?.image
  return <div ref={element} aria-label={`Travel photo for ${name}`} className={`relative overflow-hidden bg-gradient-to-br from-sky-50 via-teal-100 to-emerald-50 ${className}`}>
    {image ? <><img src={image.url} alt={image.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailed(true)} /><div className="absolute inset-x-0 bottom-0 bg-slate-950/75 px-2 py-1 text-[10px] text-white"><span>{image.label}</span> · Photo by <a href={image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.credit}</a> on <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">Pexels</a></div></> : <div className="grid h-full min-h-24 place-items-center p-3 text-center text-xs font-medium text-teal-900"><div>{query.isPending && visible ? 'Finding a travel photo…' : 'Photo unavailable'}{(query.isError || failed) && <button type="button" className="ml-2 underline" onClick={() => { setFailed(false); if (query.isError) void query.refetch() }}>Retry photo</button>}</div></div>}
  </div>
}
