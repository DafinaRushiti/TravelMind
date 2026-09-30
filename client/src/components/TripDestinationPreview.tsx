import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { DraftOrigin } from './NewTripOriginPicker'
import { Button } from './ui/button'
import { useLanguage } from '../lib/language'

type City = { id: string; name: string; country: string | null; latitude: number; longitude: number; provider: 'Mapbox' }

const countryNames = new Set<string>()
for (const language of ['en', 'sq', 'de']) {
  const displayNames = new Intl.DisplayNames([language], { type: 'region' })
  for (let first = 65; first <= 90; first++) for (let second = 65; second <= 90; second++) {
    const code = String.fromCharCode(first, second)
    const name = displayNames.of(code)
    if (name && name !== code) countryNames.add(name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
  }
}
export function isCountryName(value: string | null) {
  return Boolean(value && countryNames.has(value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()))
}
export type VerifiedTripPreview = { origin?: DraftOrigin | null; destination: City & { timezone: string }; days: { date: string; day_number: number }[]; saved: false }

export function TripDestinationPreview({ session, name, start, end, onVerified, onDestinationSelected, automatic = false }: { session: Session; name: string | null; start: string | null; end: string | null; onVerified?: (preview: VerifiedTripPreview | null) => void; onDestinationSelected?: (destination: string) => void; automatic?: boolean }) {
  const { t } = useLanguage()
  const [cities, setCities] = useState<City[]>([])
  const [preview, setPreview] = useState<VerifiedTripPreview | null>(null)
  const [chosenCity, setChosenCity] = useState<City | null>(null)
  const [query, setQuery] = useState(name ?? '')
  const [searchText, setSearchText] = useState(name ?? '')
  const [searchOpen, setSearchOpen] = useState(true)
  const searched = useRef(false)
  const verificationStarted = useRef(false)
  const searchGeneration = useRef(0)
  const verifyGeneration = useRef(0)
  const mounted = useRef(true)
  const previousName = useRef(name)
  const countryQuery = isCountryName(query)
  const search = useMutation({
    mutationFn: ({ destinationQuery }: { destinationQuery: string; generation: number; updateBrief: boolean }) => authenticatedRequest<{ destinations: City[] }>(session, `/api/destinations/search?q=${encodeURIComponent(destinationQuery)}`),
    onSuccess: (result, { destinationQuery, generation, updateBrief }) => {
      if (!mounted.current || generation !== searchGeneration.current) return
      const uniqueDestinations = (result.destinations ?? []).filter((city, index, all) => {
        const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
        const identity = `${normalize(city.name)}|${normalize(city.country ?? '')}|${city.latitude.toFixed(3)}|${city.longitude.toFixed(3)}`
        return all.findIndex(candidate => `${normalize(candidate.name)}|${normalize(candidate.country ?? '')}|${candidate.latitude.toFixed(3)}|${candidate.longitude.toFixed(3)}` === identity) === index
      })
      setQuery(destinationQuery); setCities(uniqueDestinations); setPreview(null); setChosenCity(null); verificationStarted.current = false; onVerified?.(null)
      const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
      const matches = uniqueDestinations.filter(city => normalize(city.name) === normalize(destinationQuery) || normalize(`${city.name}, ${city.country}`) === normalize(destinationQuery))
      if (automatic && matches.length === 1 && !isCountryName(destinationQuery)) selectCity(matches[0], updateBrief)
    },
  })
  const verify = useMutation({
    mutationFn: ({ city, startDate, endDate }: { city: City; generation: number; startDate: string | null; endDate: string | null }) => authenticatedRequest<VerifiedTripPreview>(session, '/api/destinations/trip-preview', {
      method: 'POST', body: JSON.stringify({ destination_id: city.id, destination_name: city.name, destination_country: city.country, start_date: startDate, end_date: endDate }),
    }),
    onSuccess: (result, { generation }) => {
      if (!mounted.current || generation !== verifyGeneration.current) return
      setPreview(result); setCities([]); onVerified?.(result)
    },
  })
  const ready = Boolean(query && query.trim().length >= 3 && start && end && end >= start)
  function runSearch(destinationQuery: string, updateBrief = false) {
    search.mutate({ destinationQuery, generation: ++searchGeneration.current, updateBrief })
  }
  function runVerify(city: City) {
    verify.mutate({ city, generation: ++verifyGeneration.current, startDate: start, endDate: end })
  }
  function cityLabel(city: City) { return city.country ? `${city.name}, ${city.country}` : city.name }
  function selectCity(city: City, updateBrief = true) {
    const label = cityLabel(city)
    setChosenCity(city); setSearchOpen(false)
    if (updateBrief) { setQuery(label); setSearchText(label); onDestinationSelected?.(label) }
  }
  useEffect(() => {
    if (!automatic || searched.current || !name || name.trim().length < 3) return
    searched.current = true
    runSearch(name)
  }, [automatic, name, search.mutate])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (previousName.current === name) return
    previousName.current = name
    const selected = chosenCity ? `${chosenCity.name}${chosenCity.country ? `, ${chosenCity.country}` : ''}` : ''
    if (selected.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim() === (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()) return
    const next = name ?? ''
    searchGeneration.current++; verifyGeneration.current++
    setQuery(next); setSearchText(next); setCities([]); setChosenCity(null); setPreview(null); setSearchOpen(true); verificationStarted.current = false; searched.current = false; onVerified?.(null)
    if (automatic && next.trim().length >= 3) { searched.current = true; runSearch(next) }
  }, [name, automatic, search.mutate, chosenCity, onVerified])
  useEffect(() => {
    if (!automatic || !ready || !chosenCity || verificationStarted.current) return
    verificationStarted.current = true
    runVerify(chosenCity)
  }, [automatic, ready, chosenCity, verify.mutate])
  function searchAlternative(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = searchText.trim()
    if (next.length < 2 || search.isPending) return
    verifyGeneration.current++
    setCities([]); setChosenCity(null); setPreview(null); verificationStarted.current = false; verify.reset(); runSearch(next, true)
  }
  function changePlace() {
    searchGeneration.current++; verifyGeneration.current++
    setSearchOpen(true); setCities([]); setChosenCity(null); setPreview(null); verificationStarted.current = false
    setQuery(name ?? ''); setSearchText(name ?? ''); search.reset(); verify.reset(); onVerified?.(null)
  }
  if (automatic) return <section className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700" aria-label="Destination and days preview">
    {search.isPending && <p role="status">{t('findingCity').replace('{city}', query)}</p>}
    {verify.isPending && <p role="status">{t('checkingDestination')}</p>}
    {chosenCity || preview ? <details className="group"><summary className="cursor-pointer font-medium">{preview ? t('destinationChecked') : t('destinationSelected')} <strong>{cityLabel(preview?.destination ?? chosenCity!)}</strong>{!ready && <span className="ml-1 font-normal">· {t('tellDates')}</span>}</summary><div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2"><p>{preview ? t('daysRange').replace('{count}', String(preview.days.length)).replace('{start}', start ?? '').replace('{end}', end ?? '') : t('tellDates')}</p><Button type="button" size="sm" variant="outline" onClick={changePlace}>{t('changeDestination')}</Button></div></details>
      : countryQuery ? <div><p className="font-medium">{t('countryNeedsCity').replace('{country}', query)}</p><p className="mt-2 text-xs">{t('countryCityHint')}</p></div>
        : cities.length > 0 ? <div><p className="font-medium">{t('whichDestination')}</p><div className="mt-2 flex flex-wrap gap-2">{cities.slice(0, 3).map(city => <Button key={city.id} type="button" size="sm" variant="outline" onClick={() => selectCity(city)}>{cityLabel(city)}</Button>)}</div></div> : null}
    {search.isSuccess && !cities.length && !preview && !countryQuery && <p>{t('cityMismatch')}</p>}
    {searchOpen && !chosenCity && !preview && <form onSubmit={searchAlternative} className="mt-3 flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-xs font-medium">{t('searchDifferentDestination')}<input aria-label={t('searchDifferentDestination')} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={searchText} onChange={event => setSearchText(event.target.value)} placeholder={t('searchDestinationPlaceholder')} /></label><Button type="submit" size="sm" variant="outline" disabled={search.isPending || searchText.trim().length < 2}>{t('searchDestination')}</Button></form>}
    {(search.isError || verify.isError) && <div role="alert"><p>{search.error?.message ?? verify.error?.message}</p><Button type="button" variant="outline" size="sm" onClick={() => chosenCity && ready ? runVerify(chosenCity) : runSearch(query)}>{t('retryDestination')}</Button></div>}
  </section>
  return <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Destination and days preview">
    <h4 className="font-bold text-slate-900">{t('verifyDestination')}</h4>
    <p className="mt-1 text-sm text-slate-600">{t('destinationIntro')}</p>
    {!preview && <Button type="button" variant="outline" className="mt-3" disabled={!ready || search.isPending || verify.isPending} onClick={() => { setCities([]); verifyGeneration.current++; verify.reset(); runSearch(query) }}>{search.isPending ? t('findingCities') : t('findDestination')}</Button>}
    {search.isError && <p role="alert" className="mt-2 text-sm text-red-700">{search.error.message}</p>}
    {search.isSuccess && !cities.length && !preview && <p className="mt-2 text-sm text-amber-800">{t('noCity')}</p>}
    {cities.length > 0 && <div className="mt-3 space-y-2"><p className="text-sm font-medium text-slate-800">{t('whichCity')}</p>{cities.map(city => <Button key={city.id} type="button" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" disabled={verify.isPending} onClick={() => runVerify(city)}>{city.name}{city.country ? `, ${city.country}` : ''}</Button>)}</div>}
    {verify.isError && <p role="alert" className="mt-2 text-sm text-red-700">{verify.error.message} {t('cityRetry')}</p>}
    {preview && <div className="mt-4 space-y-3"><div className="rounded-lg bg-teal-50 p-3 text-sm text-teal-950"><p className="font-semibold">{t('verified')} {preview.destination.name}{preview.destination.country ? `, ${preview.destination.country}` : ''}</p><p>{t('localTimezone')} {preview.destination.timezone}</p><p className="mt-1 text-xs">{t('geographyNote')}</p></div><div><p className="text-sm font-semibold text-slate-900">{t('daysReady').replace('{count}', String(preview.days.length))}</p><ol className="mt-2 grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2">{preview.days.map(day => <li key={day.date} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{t('day')} {day.day_number} · {day.date}</li>)}</ol></div><Button type="button" variant="outline" size="sm" onClick={() => { setPreview(null); onVerified?.(null); search.reset() }}>{t('chooseDifferentCity')}</Button><p className="text-xs text-slate-600">{t('nextAfterCity')}</p></div>}
  </section>
}
