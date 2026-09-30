import { useEffect, useRef } from 'react'
import { loadGooglePlaces } from '../lib/google-photo-config'

/** Google's own media renderer preserves its attribution and supports Mapbox. */
export function GooglePlacePhoto({ placeId, onError }: { placeId: string; onError: () => void }) {
  const container = useRef<HTMLDivElement>(null)
  const errorHandler = useRef(onError)
  errorHandler.current = onError
  useEffect(() => {
    let active = true
    let element: HTMLElement | undefined
    const parent = container.current
    const timer = window.setTimeout(() => { if (active) errorHandler.current() }, 20000)
    void loadGooglePlaces().then(() => {
      if (!active || !parent) return
      element = document.createElement('gmp-place-details-compact')
      element.setAttribute('orientation', 'vertical')
      element.style.cssText = 'display:block;width:100%;color-scheme:light;--gmp-mat-font-family:inherit;--gmp-mat-color-primary:#075b60;'
      const request = document.createElement('gmp-place-details-place-request')
      request.setAttribute('place', placeId)
      const config = document.createElement('gmp-place-content-config')
      const media = document.createElement('gmp-place-media')
      media.setAttribute('lightbox-preferred', '')
      config.append(media, document.createElement('gmp-place-attribution'))
      element.append(request, config)
      element.addEventListener('gmp-load', () => window.clearTimeout(timer))
      element.addEventListener('gmp-error', () => { window.clearTimeout(timer); if (active) errorHandler.current() })
      parent.replaceChildren(element)
    }).catch(() => { window.clearTimeout(timer); if (active) errorHandler.current() })
    return () => { active = false; window.clearTimeout(timer); element?.remove() }
  }, [placeId])
  return <div ref={container} className="mx-auto w-full min-w-0 max-w-[300px] rounded-xl bg-white" />
}
