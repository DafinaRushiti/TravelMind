const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? ''
export const googlePhotosEnabled = Boolean(key)
let loading: Promise<void> | null = null
type GoogleWindow = Window & { google?: { maps?: { importLibrary: (name: string) => Promise<unknown> } }; travelmindGooglePhotosReady?: () => void }

export function loadGooglePlaces(): Promise<void> {
  if (loading) return loading
  const host = window as GoogleWindow
  loading = new Promise<void>((resolve, reject) => {
    if (!key) { reject(new Error('Google photos are not configured')); return }
    if (host.google?.maps?.importLibrary) { void host.google.maps.importLibrary('places').then(() => resolve(), reject); return }
    const script = document.createElement('script')
    const timeout = window.setTimeout(() => fail(), 15000)
    const fail = () => { window.clearTimeout(timeout); script.remove(); delete host.travelmindGooglePhotosReady; reject(new Error('Google photos could not load')) }
    host.travelmindGooglePhotosReady = () => { window.clearTimeout(timeout); delete host.travelmindGooglePhotosReady; resolve() }
    const url = new URL('https://maps.googleapis.com/maps/api/js')
    url.search = new URLSearchParams({ key, v: 'weekly', libraries: 'places', loading: 'async', callback: 'travelmindGooglePhotosReady' }).toString()
    script.src = url.toString(); script.async = true; script.onerror = fail
    document.head.append(script)
  }).catch(error => { loading = null; throw error })
  return loading
}
