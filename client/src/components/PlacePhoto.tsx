import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'

interface PlaceImage { url: string; credit: string; license: string; sourceUrl: string; licenseUrl: string }

export function PlacePhoto({ session, placeId, name, className = '' }: { session: Session; placeId: string; name: string; className?: string }) {
  const element = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!element.current) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true) }, { rootMargin: '200px' })
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [])
  const query = useQuery({
    queryKey: ['place-image', session.user.id, placeId],
    queryFn: ({ signal }) => authenticatedRequest<{ image: PlaceImage | null }>(session, `/api/places/${encodeURIComponent(placeId)}/image`, { signal }),
    enabled: visible,
    staleTime: 60 * 60 * 1000,
    retry: false,
  })
  const image = failed ? null : query.data?.image
  return <div ref={element} className={`relative overflow-hidden bg-gradient-to-br from-sky-100 via-teal-100 to-blue-50 ${className}`}>
    {image ? <><img src={image.url} alt={name} loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} /><div className="absolute bottom-0 left-0 right-0 bg-slate-950/75 px-2 py-1 text-[11px] text-white"><a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.credit}</a> · <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">{image.license}</a> · Wikimedia Commons</div></> : <div className="grid h-full min-h-24 place-items-center p-3 text-center text-sm text-teal-900" aria-label={query.isPending && visible ? `Loading photo for ${name}` : `No verified photo for ${name}`}><span aria-hidden="true" className="text-3xl">⌖</span></div>}
  </div>
}
