import { currentLanguage } from './language'

/** Calendar dates use UTC for display so a trip day never shifts with the device timezone. */
export function displayDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  const locale = { en: 'en-GB', sq: 'sq-AL', de: 'de-DE' }[currentLanguage()]
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export function dateRange(start: string, end: string) {
  return start === end ? displayDate(start) : `${displayDate(start)} – ${displayDate(end)}`
}

export function placeCategory(value: string | null | undefined) {
  const language = currentLanguage()
  if (!value) return ({ en: 'Place', sq: 'Vend', de: 'Ort' })[language]
  const labels: Record<string, Record<string, string>> = {
    catering: { en: 'Food & drink', sq: 'Ushqim dhe pije', de: 'Essen und Trinken' },
    tourism: { en: 'Sight', sq: 'Atraksion', de: 'Sehenswürdigkeit' },
    commercial: { en: 'Shopping', sq: 'Pazar', de: 'Einkaufen' },
    museum: { en: 'Museum', sq: 'Muze', de: 'Museum' },
    culture: { en: 'Culture', sq: 'Kulturë', de: 'Kultur' },
    gallery: { en: 'Gallery', sq: 'Galeri', de: 'Galerie' },
    theatre: { en: 'Theatre', sq: 'Teatër', de: 'Theater' },
    beach: { en: 'Beach', sq: 'Plazh', de: 'Strand' },
    beach_resort: { en: 'Beach resort', sq: 'Resort plazhi', de: 'Strandresort' },
    accommodation: { en: 'Stay', sq: 'Akomodim', de: 'Unterkunft' },
    access: { en: 'Place', sq: 'Vend', de: 'Ort' },
    no_access: { en: 'Place', sq: 'Vend', de: 'Ort' },
  }
  const parts = value.split('.')
  const last = parts[parts.length - 1]
  return labels[last]?.[language] ?? last.replace(/[_-]/g, ' ').replace(/^./, letter => letter.toUpperCase())
}

export function tripWorkspace(tripId: string, dayId?: string, view: 'guide' | 'plan' | 'map' = 'plan') {
  const query = new URLSearchParams({ trip: tripId, view })
  if (dayId) query.set('day', dayId)
  return `/ai-guide?${query}`
}
