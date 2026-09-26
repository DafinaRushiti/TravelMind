import { JourneyGuide, type JourneyGuideHandle } from '../components/JourneyGuide'
import { TripDetailsPage } from './TripDetailsPage'
import { MapPlaceCard } from '../components/MapPlaceCard'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { AssistantReply } from '../components/AssistantReply'
import { TripBrief, type TripBriefValue } from '../components/TripBrief'
import { TripDestinationPreview, type VerifiedTripPreview } from '../components/TripDestinationPreview'
import { TripPlaceDiscovery, type DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { NewTripDayPreview, initialDayPlanSettings, reviseNewTripDayPreview, type DayPlanPreview, type DayPlanSettings } from '../components/NewTripDayPreview'
import { NewTripConfirmation } from '../components/NewTripConfirmation'
import { TripItineraryEditor, validateEditableTripPlans } from '../components/TripItineraryEditor'
import { ProposalRecovery } from '../components/ProposalRecovery'
import { SavedDayRevision } from '../components/SavedDayRevision'
import { FixedCommitmentResolver, resolvedFixedStops, type FixedChoice } from '../components/FixedCommitmentResolver'
import { PlacePhoto } from '../components/PlacePhoto'
import { forgetProposal, rememberProposal } from '../services/proposal-recovery'
import { authenticatedRequest } from '../services/authenticated-api'
import { placeSuggestionReason } from '../lib/place-suggestion'
import { buildAutomaticTripPlan } from '../lib/automatic-trip-plan'
import { replaceTripPlace } from '../lib/replace-trip-place'
import { dayReplanInterests, isDayReplanRequest, isTripWideCorrection, requestedTripDay } from '../lib/guide-request-routing'
import { savedPlaceAdditionCategory, type SavedPlaceCategory } from '../lib/saved-place-addition'
import { listAllTrips, tripRequest, type Trip } from '../services/trips'
import type { MapPlace, MapRoute } from '../components/MapboxMap'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))

type Message = { role: 'user' | 'assistant'; content: string }
type Stop = { id: string; title: string; start_time: string | null; duration_minutes: number | null; place_latitude: number | null; place_longitude: number | null; external_place_id?: string | null; is_fixed?: boolean }
type Day = { id: string; date: string; day_number: number; items: Stop[] }
type Proposal = { id: string; trip_id?: string; expires_at: string; items: { day_id?: string; favorite_id: string; name: string; address: string | null; latitude: number | null; longitude: number | null; start_time: string; duration_minutes: number }[] }
type Route = { geometry: MapRoute; distanceMeters: number; durationSeconds: number }
type SavedSuggestedPlace = { id: string; name: string; address: string | null; attribution: string }
type SavedPlace = { external_place_id: string; name: string; latitude: number; longitude: number; category: string | null; address: string | null }
function nearPreview(place: SavedPlace, destination: VerifiedTripPreview['destination']) {
  const rad = Math.PI / 180
  const a = Math.sin((place.latitude - destination.latitude) * rad / 2) ** 2 + Math.cos(place.latitude * rad) * Math.cos(destination.latitude * rad) * Math.sin((place.longitude - destination.longitude) * rad / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) <= 25
}

export function AiGuidePage({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const journeyGuide = useRef<JourneyGuideHandle>(null)
  const [journeyActive, setJourneyActive] = useState(false)
  const [journeyBusy, setJourneyBusy] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const [tripId, setTripId] = useState(() => searchParams.get('trip') ?? '')
  const [dayId, setDayId] = useState(() => searchParams.get('day') ?? '')
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [clockNow, setClockNow] = useState(Date.now())
  const [draft, setDraft] = useState('')
  const [composerMode, setComposerMode] = useState<'planning' | 'question' | 'revision'>('planning')
  const [planningStyle, setPlanningStyle] = useState<'automatic' | 'guided'>('automatic')
  const [messages, setMessages] = useState<Message[]>([])
  const [savedSuggestions, setSavedSuggestions] = useState<SavedSuggestedPlace[]>([])
  const [savedSuggestionPage, setSavedSuggestionPage] = useState(0)
  const [savedRevisionRequest, setSavedRevisionRequest] = useState<{ text: string; id: number } | null>(null)
  const [view, setView] = useState<'guide' | 'plan' | 'map'>(() => searchParams.get('view') === 'plan' ? 'plan' : 'guide')
  const [mountedPlanTripId, setMountedPlanTripId] = useState<string | null>(() => searchParams.get('view') === 'plan' ? searchParams.get('trip') : null)
  useEffect(() => { if (view === 'plan' && tripId) setMountedPlanTripId(tripId) }, [view, tripId])
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState('')
  const [tripBrief, setTripBrief] = useState<TripBriefValue | null>(null)
  const [briefQuestions, setBriefQuestions] = useState<string[]>([])
  const [autoPreferencesAnswered, setAutoPreferencesAnswered] = useState(false)
  const awaitingAutoPreferences = planningStyle === 'automatic' && Boolean(tripBrief?.destination && tripBrief.start_date && tripBrief.end_date) && !tripBrief?.interests.length && !autoPreferencesAnswered
  const requiredBriefQuestions = planningStyle === 'automatic'
    ? [...briefQuestions.filter(question => !question.startsWith('Which trip day')), ...(awaitingAutoPreferences ? ['What would you like to see or eat? You can also say surprise me.'] : [])]
    : briefQuestions
  const [briefTurns, setBriefTurns] = useState<{ question: string; answer: string }[]>([])
  const [verifiedPreview, setVerifiedPreview] = useState<VerifiedTripPreview | null>(null)
  const [discoveryOptions, setDiscoveryOptions] = useState<DiscoveryPlace[]>([])
  const [aiPlaces, setAiPlaces] = useState<DiscoveryPlace[]>([])
  const [aiPlaceOffset, setAiPlaceOffset] = useState(0)
  const [includedPlaces, setIncludedPlaces] = useState<DiscoveryPlace[]>([])
  const [newDayPreview, setNewDayPreview] = useState<DayPlanPreview | null>(null)
  const [dayPlans, setDayPlans] = useState<DayPlanPreview[]>([])
  const [daySettings, setDaySettings] = useState<Record<string, DayPlanSettings>>({})
  const [fixedChoices, setFixedChoices] = useState<FixedChoice[]>([])
  const automaticAttempt = useRef('')
  const conversationScroll = useRef<HTMLDivElement>(null)
  function changeDayPlans(plans: DayPlanPreview[]) { forgetProposal(session.user.id, 'new-trip'); setDayPlans(plans) }
  function clearDiscovery() { forgetProposal(session.user.id, 'new-trip'); setVerifiedPreview(null); setDiscoveryOptions([]); setAiPlaces([]); setAiPlaceOffset(0); setIncludedPlaces([]); setNewDayPreview(null); setDayPlans([]); setDaySettings({}); setFixedChoices([]); setSelectedMapId(null) }
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 'all'],
    queryFn: () => listAllTrips(session),
  })
  const selectedTrip = trips.data?.find(trip => trip.id === tripId)
  const savedPlaces = useQuery({ queryKey: ['favorites', session.user.id, 'planning'], queryFn: () => authenticatedRequest<{ favorites: SavedPlace[] }>(session, '/api/favorites?page=1'), enabled: Boolean(!tripId && verifiedPreview) })
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, tripId],
    queryFn: () => tripRequest<{ days: Day[]; trip: Trip }>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const currentDay = itinerary.data?.days.find(day => day.id === dayId) ?? itinerary.data?.days[0]
  useEffect(() => { if (tripId && !dayId && itinerary.data?.days[0]) setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('trip', tripId); next.set('day', previous.get('journey') === 'start' ? (itinerary.data!.days.find(day => day.items.length > 0) ?? itinerary.data!.days[0]).id : itinerary.data!.days[0].id); return next }, { replace: true }) }, [tripId, dayId, itinerary.data?.days, setSearchParams])
  const selectedDayPlan = dayPlans.find(plan => plan.day_date === (tripBrief?.selected_day ?? verifiedPreview?.days[0]?.date))
  const activeDayDate = tripBrief?.selected_day ?? verifiedPreview?.days[0]?.date
  const activeDaySettings = activeDayDate ? daySettings[activeDayDate] ?? initialDayPlanSettings(tripBrief?.interests ?? [], tripBrief?.pace ?? null) : null
  const revisionTarget = newDayPreview ?? selectedDayPlan ?? null
  const revisionState = useRef({ newDayPreview, dayPlans })
  revisionState.current = { newDayPreview, dayPlans }
  const fixedStops = tripBrief ? resolvedFixedStops(tripBrief, includedPlaces, fixedChoices) : []
  const fixedPlansReady = fixedStops !== null && fixedStops.every(fixed => dayPlans.some(plan => plan.day_date === fixed.day_date && plan.items.some(item => item.place_id === fixed.place_id && item.start_time === fixed.start_time && item.duration_minutes === fixed.duration_minutes && item.is_fixed)))
  const currentPreviewRoute = selectedDayPlan?.route ?? newDayPreview?.route
  const mappedStops = currentDay?.items.filter(stop => stop.place_latitude !== null && stop.place_longitude !== null) ?? []
  const selectedNewPlace = !tripId ? [...includedPlaces, ...discoveryOptions, ...aiPlaces].find(place => place.id === selectedMapId) : null
  const selectedSavedStop = tripId ? mappedStops.find(stop => stop.id === selectedMapId && stop.external_place_id) : null
  const selectedPhotoPlace = selectedNewPlace ? { placeId: selectedNewPlace.id, name: selectedNewPlace.name }
    : selectedSavedStop?.external_place_id ? { placeId: selectedSavedStop.external_place_id, name: selectedSavedStop.title } : null
  const mapPlaces: MapPlace[] = [
    ...mappedStops.map(stop => ({ id: stop.id, name: stop.title, latitude: stop.place_latitude!, longitude: stop.place_longitude! })),
    ...(proposal?.items ?? []).filter(stop => stop.latitude !== null && stop.longitude !== null).map(stop => ({ id: stop.favorite_id, name: stop.name, latitude: stop.latitude!, longitude: stop.longitude! })),
    ...(!tripId ? [...(selectedDayPlan?.items ?? []), ...includedPlaces.filter(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id))), ...discoveryOptions.filter(place => !includedPlaces.some(item => item.id === place.id))].map(place => ({ id: 'place_id' in place ? place.place_id : place.id, name: place.name, latitude: place.latitude, longitude: place.longitude })) : []),
  ]
  const availableAiPlaces = aiPlaces.filter(place => !includedPlaces.some(item => item.id === place.id))
  const walking = useQuery({
    queryKey: ['walking-route', session.user.id, tripId, dayId, itinerary.data?.trip?.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: Route | null }>(session, `/api/trips/${tripId}/days/${dayId}/route`, { signal }),
    enabled: Boolean(tripId && dayId && mappedStops.length >= 2), retry: false,
  })
  const generate = useMutation({
    mutationFn: (requestPreferences: string) => authenticatedRequest<{ proposal: Proposal }>(session, '/api/ai/itinerary/proposals', {
      method: 'POST', body: JSON.stringify({ trip_id: tripId, day_id: dayId, preferences: requestPreferences }),
    }),
    onSuccess: result => { setProposal(result.proposal); rememberProposal(session.user.id, { id: result.proposal.id, kind: 'itinerary', tripId, dayId }); setSavedNotice(''); setMessages(previous => [...previous, { role: 'assistant', content: 'I prepared a day-plan preview from your saved places. Review the exact stops and times on the right, then confirm or discard it.' }]) },
  })
  const apply = useMutation({
    mutationFn: (id: string) => authenticatedRequest(session, `/api/ai/itinerary/proposals/${id}/apply`, { method: 'POST' }),
    onSuccess: async () => {
      setProposal(null)
      forgetProposal(session.user.id, 'itinerary')
      setSavedNotice('The proposed stops were added to your trip.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  const checkProposal = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: { status: 'pending' | 'applied'; expires_at: string } }>(session, `/api/ai/itinerary/proposals/${id}`),
    onSuccess: async result => {
      if (result.proposal.status !== 'applied') return
      setProposal(null)
      forgetProposal(session.user.id, 'itinerary')
      setSavedNotice('The proposed stops were added to your trip.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  const markFixed = useMutation({
    mutationFn: (stop: Stop) => authenticatedRequest(session, `/api/trip-items/${stop.id}/fixed`, { method: 'PUT', body: JSON.stringify({ is_fixed: !stop.is_fixed, expected_revision: itinerary.data!.trip.revision }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }) },
  })
  useEffect(() => {
    if (!proposal) return
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [proposal])
  const proposalExpired = Boolean(proposal && Date.parse(proposal.expires_at) <= clockNow)
  const chat = useMutation({
    mutationFn: (message: string) => authenticatedRequest<{ reply: string; places?: DiscoveryPlace[]; destination_id?: string; proposal?: Proposal }>(session, '/api/ai/chat', {
      method: 'POST', body: JSON.stringify({
        message, ...(tripId ? { trip_id: tripId, ...(dayId ? { day_id: dayId } : {}) } : {}),
        ...(!tripId && verifiedPreview ? { destination_selection: {
          destination_id: verifiedPreview.destination.id, destination_name: verifiedPreview.destination.name,
          destination_country: verifiedPreview.destination.country, start_date: verifiedPreview.days[0].date,
          end_date: verifiedPreview.days[verifiedPreview.days.length - 1].date,
        } } : {}),
        history: messages.slice(-4).map(item => ({ role: item.role, content: item.content.slice(0, 800) })),
      }),
    }),
    onSuccess: (result, message) => {
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: result.reply }])
      if (result.destination_id && result.destination_id === verifiedPreview?.destination.id && result.places?.length) {
        setAiPlaces(result.places)
        setAiPlaceOffset(0)
        setDiscoveryOptions(result.places)
      }
      if (result.proposal?.trip_id === tripId && result.proposal.items[0]?.day_id === dayId) {
        setProposal(result.proposal)
        rememberProposal(session.user.id, { id: result.proposal.id, kind: 'itinerary', tripId, dayId })
        setSavedNotice('')
        setView('plan')
      }
      setDraft('')
    },
  })
  function updateBrief(value: TripBriefValue) {
    if (!tripBrief || value.destination !== tripBrief.destination || value.start_date !== tripBrief.start_date || value.end_date !== tripBrief.end_date) { clearDiscovery(); setComposerMode('planning'); setAutoPreferencesAnswered(false) }
    else setNewDayPreview(null)
    if (tripBrief && JSON.stringify(value.commitments) !== JSON.stringify(tripBrief.commitments)) { setFixedChoices([]); changeDayPlans([]) }
    if (tripBrief && (value.pace !== tripBrief.pace || JSON.stringify(value.interests) !== JSON.stringify(tripBrief.interests))) { changeDayPlans([]); setDaySettings({}) }
    if (value.selected_day !== tripBrief?.selected_day) setSelectedMapId(null)
    setTripBrief(value)
    setBriefQuestions([])
  }
  function focusNewTripPlace(id: string) {
    const plannedDay = dayPlans.find(plan => plan.items.some(item => item.place_id === id))?.day_date
    if (plannedDay && tripBrief && plannedDay !== tripBrief.selected_day) updateBrief({ ...tripBrief, selected_day: plannedDay })
    setSelectedMapId(id)
    setView('map')
  }
  const extractBrief = useMutation({
    mutationFn: (message: string) => authenticatedRequest<{ context: TripBriefValue; questions: string[] }>(session, '/api/ai/planning-context', {
      method: 'POST', body: JSON.stringify({ message, ...(tripBrief ? { context: tripBrief } : {}) }),
    }),
    onSuccess: (result, message) => {
      const next = { ...result.context, selected_day: result.context.selected_day ?? null }
      if (awaitingAutoPreferences) setAutoPreferencesAnswered(true)
      if (!tripBrief || next.destination !== tripBrief.destination || next.start_date !== tripBrief.start_date || next.end_date !== tripBrief.end_date) clearDiscovery()
      else setNewDayPreview(null)
      if (tripBrief && JSON.stringify(next.commitments) !== JSON.stringify(tripBrief.commitments)) { setFixedChoices([]); changeDayPlans([]) }
      if (tripBrief && (next.pace !== tripBrief.pace || JSON.stringify(next.interests) !== JSON.stringify(tripBrief.interests))) { changeDayPlans([]); setDaySettings({}) }
      setTripBrief(next)
      setBriefTurns(previous => [...previous, { question: tripBrief ? requiredBriefQuestions[0] ?? 'Brief update' : 'Trip description', answer: message }].slice(-6))
      setBriefQuestions(result.questions)
      setDraft('')
      setView('guide')
    },
  })
  const automaticPlan = useMutation({
    mutationFn: ({ trip, interests, pace, fixed }: { trip: VerifiedTripPreview; interests: string[]; pace: TripBriefValue['pace']; fixed: NonNullable<typeof fixedStops> }) => buildAutomaticTripPlan(session, trip, interests, pace, fixed),
    onSuccess: (result, input) => {
      if (!verifiedPreview || verifiedPreview.destination.id !== input.trip.destination.id || verifiedPreview.days[0].date !== input.trip.days[0].date || verifiedPreview.days.at(-1)?.date !== input.trip.days.at(-1)?.date || JSON.stringify(tripBrief?.interests) !== JSON.stringify(input.interests) || tripBrief?.pace !== input.pace || JSON.stringify(fixedStops) !== JSON.stringify(input.fixed)) return
      setIncludedPlaces(result.places)
      setDayPlans(result.plans)
      setNewDayPreview(null)
      setComposerMode('revision')
      setMessages(previous => [...previous, { role: 'assistant', content: `I drafted ${result.plans.length} day${result.plans.length === 1 ? '' : 's'} using ${result.places.length} verified places. ${result.plans.some(plan => plan.provisional_schedule) ? 'Some visit times are provisional because AI scheduling failed; check them in Plan. ' : ''}Review the stops and route in Plan. Tell me what to change for the selected day before saving.` }])
    },
  })
  const reviseInGuide = useMutation({
    mutationFn: ({ current, settings, request, trip }: { current: DayPlanPreview; settings: DayPlanSettings; request: string; trip: VerifiedTripPreview; isFreshPreview: boolean }) => reviseNewTripDayPreview(session, trip, current, settings, request),
    onSuccess: (result, variables) => {
      const latest = variables.isFreshPreview ? revisionState.current.newDayPreview : revisionState.current.dayPlans.find(plan => plan.day_date === variables.current.day_date)
      if (!latest || JSON.stringify(latest) !== JSON.stringify(variables.current)) return
      if (variables.isFreshPreview) setNewDayPreview(result.preview)
      else changeDayPlans(revisionState.current.dayPlans.map(plan => plan.day_date === variables.current.day_date ? result.preview : plan))
      setMessages(previous => [...previous, { role: 'user', content: variables.request }, { role: 'assistant', content: result.changes.length ? result.changes.join('\n') : `Updated the unsaved plan for ${variables.current.day_date}. Review its times and route before saving.` }])
      setDraft('')
    },
  })
  const discoverSavedPlaces = useMutation({
    mutationFn: ({ category }: { category: SavedPlaceCategory; message: string }) => authenticatedRequest<{ places: SavedSuggestedPlace[] }>(session, `/api/places/trip/${tripId}?category=${category}`),
    onSuccess: (result, input) => {
      const existing = new Set(currentDay?.items.map(item => item.external_place_id) ?? [])
      const choices = result.places.filter(place => !existing.has(place.id))
      setSavedSuggestions(choices)
      setSavedSuggestionPage(0)
      setMessages(previous => [...previous, { role: 'user', content: input.message }, { role: 'assistant', content: choices.length ? `I found ${choices.length} nearby verified ${input.category === 'restaurants' ? 'restaurants' : input.category}. Choose one to add to Day ${currentDay?.day_number ?? ''}, or see more choices. You can ask me to add more stops afterward. Menus and opening hours are not verified.` : `I could not find another verified ${input.category === 'restaurants' ? 'restaurant' : 'place'} near this trip. Try another type or use Explore.` }])
      setDraft('')
      setView('guide')
    },
  })
  const addSavedPlace = useMutation({
    mutationFn: (place: SavedSuggestedPlace) => authenticatedRequest(session, `/api/trip-days/${dayId}/places`, { method: 'POST', body: JSON.stringify({ place_id: place.id, expected_revision: itinerary.data!.trip.revision }) }),
    onSuccess: async (_result, place) => {
      setSavedSuggestions(previous => previous.filter(option => option.id !== place.id))
      setSavedSuggestionPage(0)
      setMessages(previous => [...previous, { role: 'assistant', content: `Added ${place.name} to this day. Review its visit time and walking route in Plan before you go.` }])
      await queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] })
    },
  })
  function findSavedPlaceOptions(message: string, category: SavedPlaceCategory) {
    setSavedSuggestions([])
    setSavedRevisionRequest(null)
    setView('guide')
    discoverSavedPlaces.mutate({ message, category })
  }
  const replaceInGuide = useMutation({
    mutationFn: ({ current, settings, request, trip, excluded }: { current: DayPlanPreview; settings: DayPlanSettings; request: string; trip: VerifiedTripPreview; isFreshPreview: boolean; excluded: string[] }) => replaceTripPlace(session, trip, current, settings, request, excluded),
    onSuccess: (result, variables) => {
      const latest = variables.isFreshPreview ? revisionState.current.newDayPreview : revisionState.current.dayPlans.find(plan => plan.day_date === variables.current.day_date)
      if (!latest || JSON.stringify(latest) !== JSON.stringify(variables.current)) return
      const old = latest.items.find(item => item.place_id === result.target_place_id)
      if (variables.isFreshPreview) setNewDayPreview(result.preview)
      else changeDayPlans(revisionState.current.dayPlans.map(plan => plan.day_date === variables.current.day_date ? result.preview : plan))
      setIncludedPlaces(previous => [...previous.filter(place => place.id !== result.target_place_id), result.replacement])
      setMessages(previous => [...previous, { role: 'user', content: variables.request }, { role: 'assistant', content: `I replaced ${old?.name ?? 'that stop'} with ${result.replacement.name}, a verified place. ${result.preview.provisional_schedule ? 'The new times are provisional. ' : ''}Review the updated day and route before saving.` }])
      setDraft('')
    },
  })
  const replanDayInGuide = useMutation({
    mutationFn: async ({ current, request, trip, fixed, excluded, pace, otherStopCount }: { current: DayPlanPreview; request: string; trip: VerifiedTripPreview; fixed: NonNullable<typeof fixedStops>; excluded: string[]; pace: TripBriefValue['pace']; otherStopCount: number }) => {
      const singleDayTrip = { ...trip, days: trip.days.filter(day => day.date === current.day_date) }
      const result = await buildAutomaticTripPlan(session, singleDayTrip, dayReplanInterests(request), pace, fixed, excluded)
      if (!result.plans[0] || otherStopCount + result.plans[0].items.length > 20) throw new Error('The new day would exceed the 20-stop trip limit. Your current preview is unchanged.')
      return result
    },
    onSuccess: (result, variables) => {
      const latest = revisionState.current.dayPlans.find(plan => plan.day_date === variables.current.day_date)
      if (!latest || JSON.stringify(latest) !== JSON.stringify(variables.current)) return
      changeDayPlans(revisionState.current.dayPlans.map(plan => plan.day_date === variables.current.day_date ? result.plans[0] : plan))
      setIncludedPlaces(previous => {
        const kept = previous.filter(place => !variables.current.items.some(item => item.place_id === place.id) || variables.excluded.includes(place.id))
        return [...kept, ...result.places.filter(place => !kept.some(existing => existing.id === place.id))]
      })
      setTripBrief(previous => previous ? { ...previous, selected_day: variables.current.day_date } : previous)
      setMessages(previous => [...previous, { role: 'user', content: variables.request }, { role: 'assistant', content: `I rebuilt ${variables.current.day_date} around your request using verified places. Other days and fixed stops stay in place. Review the new day and route before saving.` }])
      setDraft('')
    },
  })
  const linkedTrip = searchParams.get('trip') ?? ''
  const linkedDay = searchParams.get('day') ?? ''
  useEffect(() => {
    if (linkedTrip !== tripId) {
      setTripId(linkedTrip)
      setDayId(linkedDay)
      setProposal(null)
      setTripBrief(null)
      setBriefQuestions([])
      setBriefTurns([])
      setSavedNotice('')
      setMessages([])
      setSavedSuggestions([])
      setSavedRevisionRequest(null)
      setDraft('')
      clearDiscovery()
      chat.reset(); generate.reset(); apply.reset(); extractBrief.reset(); reviseInGuide.reset()
    } else if (linkedDay !== dayId) {
      setDayId(linkedDay)
      setProposal(null)
      setSelectedMapId(null)
      setSavedNotice('')
      setSavedSuggestions([])
      setSavedRevisionRequest(null)
      generate.reset(); apply.reset()
    }
  // URL navigation is the authoritative trip/day selection; other state changes should not reset it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedTrip, linkedDay])
  useEffect(() => {
    if (tripId || planningStyle !== 'automatic' || !verifiedPreview || !tripBrief || requiredBriefQuestions.length || fixedStops === null || dayPlans.length) return
    const key = `${verifiedPreview.destination.id}:${verifiedPreview.days[0].date}:${verifiedPreview.days.at(-1)?.date}:${tripBrief.interests.join(',')}:${tripBrief.pace}:${JSON.stringify(fixedStops)}`
    if (automaticAttempt.current === key) return
    automaticAttempt.current = key
    automaticPlan.mutate({ trip: verifiedPreview, interests: tripBrief.interests, pace: tripBrief.pace, fixed: fixedStops })
  // The key prevents retries caused by mutation state changes. A mode switch permits a deliberate retry.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, planningStyle, verifiedPreview, tripBrief, requiredBriefQuestions.length, dayPlans.length, JSON.stringify(fixedStops)])
  useEffect(() => {
    const pane = conversationScroll.current
    if (pane) pane.scrollTop = pane.scrollHeight
  }, [briefTurns.length, messages.length, verifiedPreview, automaticPlan.isPending, automaticPlan.isError])
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = draft.trim()
    const savedAddCategory = tripId ? savedPlaceAdditionCategory(message) : null
    if (savedAddCategory && currentDay) { findSavedPlaceOptions(message, savedAddCategory); return }
    if (!message || chat.isPending || extractBrief.isPending || reviseInGuide.isPending || replaceInGuide.isPending || replanDayInGuide.isPending) return
    if (tripId && currentDay && /\b(move|reorder|retime|schedule|reschedule|shift|shorten|remove|later|earlier)\b/i.test(message)) {
      setSavedRevisionRequest({ text: message, id: Date.now() })
      setMessages(previous => [...previous, { role: 'user', content: message }])
      setDraft('')
      return
    }
    if (tripId && currentDay && /\b(suggest|plan|create|make)\b.*\b(day|itinerary|stops)\b/i.test(message)) {
      setMessages(previous => [...previous, { role: 'user', content: message }])
      generate.mutate(message)
      setDraft('')
      return
    }
    if (journeyActive) { if (!message || journeyBusy) return; void journeyGuide.current?.ask(message).then(() => setDraft('')).catch(() => undefined); return }
    if (!tripId && composerMode === 'revision' && isTripWideCorrection(message)) {
      setComposerMode('planning')
      extractBrief.mutate(message)
      return
    }
    if (!tripId && composerMode === 'revision' && (!revisionTarget || !verifiedPreview || message.length < 3)) return
    if (!tripId && composerMode === 'revision' && revisionTarget && verifiedPreview) {
      const requestedDay = requestedTripDay(message, verifiedPreview.days)
      const target = requestedDay.date ? dayPlans.find(plan => plan.day_date === requestedDay.date) ?? (newDayPreview?.day_date === requestedDay.date ? newDayPreview : null) : requestedDay.specified ? null : revisionTarget
      if (!target) {
        setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'That day has no draft itinerary yet. Which planned day would you like me to change?' }])
        setDraft('')
        return
      }
      const settings = daySettings[target.day_date] ?? initialDayPlanSettings(tripBrief?.interests ?? [], tripBrief?.pace ?? null)
      if (requestedDay.specified && dayPlans.some(plan => plan.day_date === target.day_date) && isDayReplanRequest(message) && !/\b(replace|swap)\b/i.test(message) && fixedStops) {
        const excluded = dayPlans.filter(plan => plan.day_date !== target.day_date).flatMap(plan => plan.items.map(item => item.place_id))
        replanDayInGuide.mutate({ current: target, request: message, trip: verifiedPreview, fixed: fixedStops.filter(stop => stop.day_date === target.day_date), excluded, pace: tripBrief?.pace ?? null, otherStopCount: excluded.length })
      } else if (/\b(replace|swap)\b/i.test(message)) replaceInGuide.mutate({ current: target, settings, request: message, trip: verifiedPreview, isFreshPreview: target === newDayPreview, excluded: dayPlans.filter(plan => plan.day_date !== target.day_date).flatMap(plan => plan.items.map(item => item.place_id)) })
      else reviseInGuide.mutate({ current: target, settings, request: message, trip: verifiedPreview, isFreshPreview: target === newDayPreview })
    } else if (!tripId && composerMode === 'planning') extractBrief.mutate(message)
    else chat.mutate(message)
  }

  return <div className="mx-auto flex h-full min-h-0 max-w-[1560px] flex-col gap-2">
    <header className="flex shrink-0 items-center justify-between gap-3 px-2 py-1"><div className="min-w-0"><h1 className="truncate text-lg font-bold tracking-tight text-slate-950 sm:text-xl">{selectedTrip?.title ?? verifiedPreview?.destination.name ?? 'Plan your next trip'}</h1><p className="text-xs text-slate-500">Your guide, itinerary, and route in one place</p></div><span className="shrink-0 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">{tripId ? 'Saved trip' : 'Planning'}</span></header>
    {!tripId && <p role="status" className="shrink-0 px-2 text-xs text-teal-800">Next: {!tripBrief ? 'describe your trip' : requiredBriefQuestions.length ? 'answer the next question' : !verifiedPreview ? 'checking your destination and dates' : planningStyle === 'automatic' && automaticPlan.isPending ? 'AI is drafting your trip' : !includedPlaces.length ? planningStyle === 'automatic' ? automaticPlan.isError ? 'retry the draft or adjust your preferences' : 'preparing your itinerary' : 'choose places in Guide' : !dayPlans.length ? 'build your day plan' : 'review your itinerary and prepare exact confirmation in Guide'}.</p>}
    <ProposalRecovery session={session} onSaved={() => void Promise.all([queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id] })])} />
    <div className="flex shrink-0 flex-wrap items-center gap-2 px-2" aria-label="Planning context">
      <label className="block min-w-0 flex-1 text-xs text-slate-600"><span className="sr-only">Trip context</span>
        <select aria-label="Trip context" className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal" value={tripId} disabled={chat.isPending || generate.isPending || apply.isPending || extractBrief.isPending} onChange={event => setSearchParams(event.target.value ? { trip: event.target.value } : {})}>
          <option value="">New trip or general questions</option>
          {trips.data?.map(trip => <option key={trip.id} value={trip.id}>{trip.title} · {trip.destination_name}</option>)}
        </select>
      </label>
      {tripId ? <label className="block min-w-0 flex-1 text-xs text-slate-600"><span className="sr-only">Trip day</span>
        <select aria-label="Trip day" className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal" value={dayId} onChange={event => setSearchParams(event.target.value ? { trip: tripId, day: event.target.value } : { trip: tripId })} disabled={generate.isPending || apply.isPending}>
          <option value="">Choose a day</option>
          {itinerary.data?.days.map(day => <option key={day.id} value={day.id}>Day {day.day_number} · {day.date}</option>)}
        </select>
      </label> : <div className="hidden text-xs text-slate-500 sm:block">{verifiedPreview ? `${verifiedPreview.destination.name} · ${tripBrief?.selected_day ?? 'Choose a day in Plan'} · unsaved preview` : 'Describe a new trip in Guide, then review it in Plan.'}</div>}
      {trips.isPending && <p role="status" className="text-sm text-slate-600">Loading your trips…</p>}
      {trips.isError && <p role="alert" className="text-sm text-red-700">Trips could not load. General questions still work.</p>}
    </div>
    <div className="flex shrink-0 gap-1 border-b border-slate-200 px-2" role="group" aria-label="Planning views">{(['guide', 'plan', 'map'] as const).map(value => <Button key={value} type="button" variant={view === value ? 'secondary' : 'outline'} aria-pressed={view === value} onClick={() => setView(value)} className="min-w-20 rounded-none border-0 capitalize shadow-none">{value}</Button>)}</div>
    <div className="grid min-h-0 min-w-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(19rem,1fr)]">
      <section className={`${view === 'guide' ? 'flex' : 'hidden lg:flex'} h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white`} aria-label="AI Guide conversation">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2"><div><h2 className="font-bold text-slate-950">Your AI guide</h2><p className="text-xs text-slate-600">Plan together, then review each change.</p></div><span className="size-3 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" /></div>
        <div ref={conversationScroll} className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-gradient-to-b from-white to-sky-50/40 p-4 sm:p-5" aria-live="polite">
          {tripId && currentDay && <JourneyGuide key={tripId + currentDay.id} ref={journeyGuide} session={session} tripId={tripId} dayId={currentDay.id} tripRevision={itinerary.data!.trip.revision} stops={currentDay.items} startOnOpen={searchParams.get('journey') === 'start'} onActive={setJourneyActive} onBusy={setJourneyBusy} onShowMap={id => { setSelectedMapId(id); setView('map') }} />}
          {!journeyActive && messages.length === 0 && briefTurns.length === 0 && <div className="rounded-xl bg-sky-50 p-5 text-slate-700"><h2 className="font-bold text-slate-950">{tripId ? `Plan your ${selectedTrip?.destination_name ?? 'trip'} day together` : 'What would you like to explore?'}</h2><p className="mt-2 text-sm">{tripId ? `Ask me to add a food stop, find a museum, or change the order of Day ${currentDay?.day_number ?? 1}. Nearby place choices appear here; Plan holds the detailed schedule.` : 'Describe your destination, dates, and interests to start a trip. You can also switch to general questions. This conversation stays in this tab.'}</p></div>}
          {aiPlaces.length > 0 && verifiedPreview && !tripId && planningStyle === 'guided' && <div className="rounded-xl border border-teal-200 bg-teal-50 p-3"><h2 className="font-semibold text-slate-950">Verified places near {verifiedPreview.destination.name}</h2><div className="mt-2 flex snap-x gap-2 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible xl:grid-cols-3">{availableAiPlaces.slice(aiPlaceOffset, aiPlaceOffset + 3).map(place => <article key={place.id} className="min-w-[min(80vw,16rem)] snap-start rounded-lg bg-white p-2 text-sm sm:min-w-0"><PlacePhoto session={session} placeId={place.id} name={place.name} className="mb-2 h-20 rounded-lg" /><p className="font-semibold">{place.name}</p><p className="line-clamp-2 text-xs text-slate-600">{place.address ?? 'Address unavailable'}</p><p className="mt-1 text-xs text-teal-900">{placeSuggestionReason(place.category, tripBrief?.interests ?? [], verifiedPreview.destination.name)}</p><p className="text-xs text-slate-500">{place.attribution}</p><div className="mt-2 flex flex-wrap gap-1"><Button type="button" size="sm" variant={includedPlaces.some(item => item.id === place.id) ? 'secondary' : 'default'} disabled={includedPlaces.some(item => item.id === place.id)} onClick={() => { setNewDayPreview(null); setAiPlaceOffset(0); setIncludedPlaces(previous => [...previous, place]) }}>{includedPlaces.some(item => item.id === place.id) ? 'Included' : 'Include in preview'}</Button><Button type="button" size="sm" variant="outline" onClick={() => focusNewTripPlace(place.id)}>View on map</Button></div></article>)}</div>{availableAiPlaces.length > 3 && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setAiPlaceOffset(current => current + 3 >= availableAiPlaces.length ? 0 : current + 3)}>Show another</Button>}</div>}
        {!tripId && <div className="space-y-3" aria-label="Trip brief conversation">{briefTurns.map((turn, index) => <div key={index} className="space-y-3">{!['Trip description', 'Brief update'].includes(turn.question) && <p className="mr-auto max-w-[90%] rounded-2xl bg-slate-50 p-3 text-sm text-slate-800">{turn.question}</p>}<p className="ml-auto max-w-[85%] rounded-2xl bg-sky-100 p-3 text-sm text-slate-900">{turn.answer}</p></div>)}{requiredBriefQuestions.length > 0 && <p className="mr-auto max-w-[90%] rounded-2xl bg-slate-50 p-3 text-sm text-slate-800" role="status">{requiredBriefQuestions[0]}</p>}{extractBrief.isPending && <p role="status" className="text-sm text-slate-600">Thinking about your trip...</p>}{extractBrief.isError && <p role="alert" className="text-sm text-red-700">{extractBrief.error.message} Your message is ready to retry.</p>}</div>}
          {messages.map((item, index) => <div key={index} className={`max-w-[90%] whitespace-pre-wrap rounded-2xl p-4 text-sm leading-relaxed sm:max-w-[80%] ${item.role === 'user' ? 'ml-auto bg-sky-100 text-slate-900' : 'bg-slate-50 text-slate-800'}`}><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-teal-800">{item.role === 'user' ? 'You' : 'AI Guide'}</span>{item.role === 'assistant' ? <AssistantReply content={item.content} /> : item.content}</div>)}
          {generate.isPending && <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm">Preparing a day plan from your saved places…</p>}
          {generate.isError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{generate.error.message} Your trip is unchanged.</p>}
          {savedRevisionRequest && tripId && currentDay && <SavedDayRevision key={`${tripId}:${currentDay.id}:${savedRevisionRequest.id}`} session={session} tripId={tripId} dayId={currentDay.id} fixedStops={currentDay.items.filter(item => item.is_fixed).map(item => item.title)} chatRequest={savedRevisionRequest.text} onApplied={() => { setSavedRevisionRequest(null); setMessages(previous => [...previous, { role: 'assistant', content: 'The reviewed day change was saved. Check the updated times and route in Plan.' }]); void queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }) }} />}
          {savedSuggestions.length > 0 && <section className="rounded-xl border border-teal-200 bg-teal-50 p-3" aria-label="Nearby place choices"><h3 className="font-semibold text-slate-950">Choose a verified place for this day</h3><p className="mt-1 text-xs text-slate-600">Place details come from Geoapify. Photos, menus, and opening hours are not verified here.</p><div className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible xl:grid-cols-3">{savedSuggestions.slice(savedSuggestionPage * 3, savedSuggestionPage * 3 + 3).map(place => <article key={place.id} className="min-w-[min(76vw,15rem)] snap-start rounded-xl border border-teal-100 bg-white p-2 sm:min-w-0"><PlacePhoto session={session} placeId={place.id} name={place.name} className="mb-2 h-20 rounded-lg" /><p className="line-clamp-2 text-sm font-semibold text-slate-900">{place.name}</p><p className="line-clamp-2 text-xs text-slate-600">{place.address ?? 'Address unavailable'}</p><p className="mt-1 text-[11px] text-slate-500">{place.attribution}</p><Button type="button" size="sm" className="mt-2 w-full" disabled={addSavedPlace.isPending} onClick={() => addSavedPlace.mutate(place)}>{addSavedPlace.isPending && addSavedPlace.variables?.id === place.id ? 'Adding…' : 'Add to this day'}</Button></article>)}</div>{savedSuggestions.length > 3 && <div className="mt-2 flex items-center justify-between gap-2 text-xs"><Button type="button" variant="outline" size="sm" disabled={savedSuggestionPage === 0} onClick={() => setSavedSuggestionPage(page => page - 1)}>Previous choices</Button><span>{savedSuggestionPage * 3 + 1}–{Math.min(savedSuggestionPage * 3 + 3, savedSuggestions.length)} of {savedSuggestions.length}</span><Button type="button" variant="outline" size="sm" disabled={(savedSuggestionPage + 1) * 3 >= savedSuggestions.length} onClick={() => setSavedSuggestionPage(page => page + 1)}>More choices</Button></div>}{addSavedPlace.isError && <p role="alert" className="mt-2 text-sm text-red-700">{addSavedPlace.error.message} Nothing was added. Try again after refreshing the trip.</p>}</section>}
          {discoverSavedPlaces.isPending && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">Finding nearby verified places for this day…</p>}
          {discoverSavedPlaces.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{discoverSavedPlaces.error.message} Your trip is unchanged. The request is ready to retry.</p>}
          {!tripId && tripBrief && <>
            <TripDestinationPreview automatic key={`${tripBrief.destination}|${tripBrief.start_date}|${tripBrief.end_date}`} session={session} name={tripBrief.destination} start={tripBrief.start_date} end={tripBrief.end_date} onVerified={value => { clearDiscovery(); setVerifiedPreview(value); setComposerMode(value && !requiredBriefQuestions.length ? 'question' : 'planning') }} />
            {verifiedPreview && planningStyle === 'automatic' && <FixedCommitmentResolver brief={tripBrief} places={includedPlaces} choices={fixedChoices} session={session} trip={verifiedPreview} onInclude={place => setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place])} onChange={choices => { setFixedChoices(choices); setNewDayPreview(null); changeDayPlans([]) }} />}
            {verifiedPreview && planningStyle === 'guided' && <TripPlaceDiscovery key={verifiedPreview.destination.id} session={session} preview={verifiedPreview} included={includedPlaces} onInclude={place => { setNewDayPreview(null); setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place]) }} onView={place => focusNewTripPlace(place.id)} onOptions={setDiscoveryOptions} />}
            {verifiedPreview && dayPlans.length > 0 && !fixedPlansReady && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Resolve and schedule every fixed plan at its reported place and time before final review.</p>}
            {verifiedPreview && dayPlans.length > 0 && fixedPlansReady && !validateEditableTripPlans(dayPlans, verifiedPreview) && <NewTripConfirmation key={`${verifiedPreview.destination.id}:${JSON.stringify(dayPlans.map(plan => ({ date: plan.day_date, items: plan.items.map(item => [item.place_id, item.start_time, item.duration_minutes, item.is_fixed]) })))}`} session={session} trip={verifiedPreview} dayPlans={dayPlans} autoPrepare={planningStyle === 'automatic'} onSaved={() => void queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] })} />}
          </>}
          {chat.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">AI Guide is thinking…</p>}
          {automaticPlan.isPending && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">Finding verified places and drafting each day…</p>}
          {automaticPlan.isError && planningStyle === 'automatic' && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{automaticPlan.error.message} Your trip details remain available. <Button type="button" variant="outline" size="sm" className="ml-2" onClick={() => { automaticAttempt.current = ''; automaticPlan.reset(); if (verifiedPreview && tripBrief && fixedStops) automaticPlan.mutate({ trip: verifiedPreview, interests: tripBrief.interests, pace: tripBrief.pace, fixed: fixedStops }) }}>Try again</Button></div>}
          {!tripId && planningStyle === 'automatic' && Boolean(tripBrief?.commitments.length) && fixedStops === null && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Confirm each fixed plan's date, local time, verified place, and visit duration so I can plan around it.</p>}
          {chat.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{chat.error.message} Your question is still in the box so you can try again.</p>}
          {reviseInGuide.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Reviewing the requested day change…</p>}
          {reviseInGuide.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{reviseInGuide.error.message} Your current preview is unchanged; your request is ready to retry.</p>}
          {replaceInGuide.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Finding a verified replacement and checking the updated day…</p>}
          {replaceInGuide.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{replaceInGuide.error.message} Your current preview is unchanged; your request is ready to retry.</p>}
          {replanDayInGuide.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Finding verified places and rebuilding that day…</p>}
          {replanDayInGuide.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{replanDayInGuide.error.message} Your current preview is unchanged; your request is ready to retry.</p>}
        </div>
        <div className="shrink-0 space-y-2 border-t border-slate-100 bg-white p-2 sm:p-3">
        {!tripId && <div className="flex flex-wrap gap-2" role="group" aria-label="Planning style"><Button type="button" variant={planningStyle === 'automatic' ? 'secondary' : 'outline'} aria-pressed={planningStyle === 'automatic'} onClick={() => { automaticAttempt.current = ''; setPlanningStyle('automatic') }}>Plan for me</Button><Button type="button" variant={planningStyle === 'guided' ? 'secondary' : 'outline'} aria-pressed={planningStyle === 'guided'} onClick={() => setPlanningStyle('guided')}>Choose with me</Button></div>}
        {!tripId && <details className="text-xs text-slate-600"><summary className="cursor-pointer py-1">Conversation options</summary><div className="flex flex-wrap gap-2" role="group" aria-label="Conversation mode">
          <Button type="button" variant={composerMode === 'planning' ? 'secondary' : 'outline'} aria-pressed={composerMode === 'planning'} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onClick={() => setComposerMode('planning')}>{tripBrief ? 'Update trip details' : 'Plan a trip'}</Button>
          <Button type="button" variant={composerMode === 'question' ? 'secondary' : 'outline'} aria-pressed={composerMode === 'question'} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onClick={() => setComposerMode('question')}>{verifiedPreview ? 'Find places or ask' : 'Ask a general question'}</Button>
          {revisionTarget && <Button type="button" variant={composerMode === 'revision' ? 'secondary' : 'outline'} aria-pressed={composerMode === 'revision'} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onClick={() => setComposerMode('revision')}>Revise day plan</Button>}
        </div></details>}
        <form onSubmit={send} className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"><label className="sr-only" htmlFor="ai-guide-message">Ask AI Guide</label><textarea id="ai-guide-message" className="h-12 min-h-12 min-w-0 flex-1 resize-none rounded-md border-0 bg-white p-3 text-sm" placeholder={composerMode === 'revision' ? 'Move lunch later or replace the museum with a mall…' : 'Ask about your trip…'} value={draft} onChange={event => setDraft(event.target.value)} maxLength={composerMode === 'revision' ? 1000 : 2000} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending || replaceInGuide.isPending || replanDayInGuide.isPending} required /><Button className="bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending || replaceInGuide.isPending || replanDayInGuide.isPending || (!tripId && !journeyActive && composerMode === 'revision' && (!revisionTarget || draft.trim().length < 3)) || !draft.trim()}>Send</Button></form>
        </div>
      </section>
      <div className={`${view === 'guide' ? 'hidden lg:block' : 'block'} min-h-0 min-w-0 space-y-3 overflow-y-auto`}>
        <section className={`${view === 'map' ? 'hidden' : view === 'plan' ? 'block' : 'hidden lg:block'} rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5`} aria-label="Current day and proposed plan">
          {(!tripId || view !== 'plan') && <><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-950">{currentDay ? `Day ${currentDay.day_number} · ${currentDay.date}` : 'Your trip plan'}</h2>{selectedTrip && <Button type="button" size="sm" variant="outline" onClick={() => setView('plan')}>Edit in Plan</Button>}</div>
          {selectedTrip ? <p className="mt-1 text-sm text-slate-600">{selectedTrip.destination_name} · {selectedTrip.start_date}–{selectedTrip.end_date}</p> : <p className="mt-2 text-sm text-slate-600">{tripBrief ? 'Draft itinerary: review and edit before saving.' : 'Describe a trip with your guide to build an itinerary here.'}</p>}</>}
          {!tripId && tripBrief && <div className="mt-4 space-y-3" aria-label="Unsaved trip summary">
            <p className="font-semibold text-slate-900">{verifiedPreview?.destination.name ?? tripBrief.destination ?? 'Choose your destination'}</p>
            <p className="text-sm text-slate-600">{tripBrief.start_date ?? 'Arrival date needed'} / {tripBrief.end_date ?? 'Departure date needed'}</p>
            <p className="text-sm text-teal-800">{includedPlaces.length} places chosen / {dayPlans.length} days planned / not saved</p>
            <details className="rounded-xl border border-slate-200 bg-white p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-800">Edit trip details</summary><TripBrief value={tripBrief} onChange={updateBrief} onDiscard={() => { clearDiscovery(); setTripBrief(null); setBriefQuestions([]); setBriefTurns([]) }} /></details>
            {verifiedPreview && planningStyle === 'guided' && <FixedCommitmentResolver brief={tripBrief} places={includedPlaces} choices={fixedChoices} session={session} trip={verifiedPreview} onInclude={place => setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place])} onChange={choices => { setFixedChoices(choices); setNewDayPreview(null); changeDayPlans([]) }} />}
            {verifiedPreview && savedPlaces.data?.favorites.some(place => nearPreview(place, verifiedPreview.destination) && !includedPlaces.some(item => item.id === place.external_place_id)) && <div className="mt-4 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Optional saved places nearby</h3><div className="mt-2 flex flex-wrap gap-2">{savedPlaces.data.favorites.filter(place => nearPreview(place, verifiedPreview.destination) && !includedPlaces.some(item => item.id === place.external_place_id)).slice(0, 8).map(place => <Button key={place.external_place_id} type="button" variant="outline" size="sm" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => [...previous, { id: place.external_place_id, name: place.name, latitude: place.latitude, longitude: place.longitude, category: place.category ?? '', address: place.address, provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' }]) }}>Include {place.name}</Button>)}</div></div>}
            {includedPlaces.length > 0 && <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-800">Manage selected places</summary><ul className="mt-2 space-y-2">{includedPlaces.map(place => <li key={place.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 text-sm ${selectedMapId === place.id ? 'bg-sky-50 ring-1 ring-sky-300' : ''}`}><span>{place.name}</span><span className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" onClick={() => focusNewTripPlace(place.id)}>View on map</Button><Button type="button" size="sm" variant="ghost" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => previous.filter(item => item.id !== place.id)); changeDayPlans(dayPlans.map(plan => ({ ...plan, items: plan.items.filter(item => item.place_id !== place.id) })).filter(plan => plan.items.length)) }}>Remove</Button></span></li>)}</ul><p className="mt-3 text-xs text-slate-600">These choices are only in this tab. Review the exact plan and confirm in Guide to save your trip.</p></details>}
            {verifiedPreview && activeDayDate && activeDaySettings && planningStyle === 'guided' && includedPlaces.some(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id))) && <NewTripDayPreview session={session} trip={verifiedPreview} places={includedPlaces.filter(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id)))} selectedDate={tripBrief.selected_day} onSelectDate={date => updateBrief({ ...tripBrief, selected_day: date })} fixedStops={(fixedStops ?? []).filter(item => item.day_date === activeDayDate)} blocked={fixedStops === null} value={newDayPreview} onChange={setNewDayPreview} settings={activeDaySettings} onSettingsChange={settings => { setDaySettings(previous => ({ ...previous, [activeDayDate]: settings })); setNewDayPreview(null) }} />}
            {newDayPreview && <Button type="button" className="mt-3" onClick={() => { changeDayPlans([...dayPlans.filter(plan => plan.day_date !== newDayPreview.day_date), newDayPreview].sort((a, b) => a.day_date.localeCompare(b.day_date))); setNewDayPreview(null) }}>Add this day to trip preview</Button>}
            {verifiedPreview && dayPlans.length > 0 && <><div className="space-y-3" aria-label="Draft itinerary">{dayPlans.map(plan => <div key={plan.day_date} className="rounded-xl border border-slate-200 bg-white p-3"><h3 className="text-sm font-bold">{plan.day_date}</h3><ol className="mt-2 space-y-2">{plan.items.map(item => <li key={item.place_id} className="flex gap-3 text-sm"><span className="text-teal-700">{item.start_time}</span><span>{item.name}</span></li>)}</ol></div>)}</div><details><summary className="cursor-pointer text-sm font-semibold text-teal-800">Edit itinerary</summary><TripItineraryEditor trip={verifiedPreview} plans={dayPlans} onChange={changeDayPlans} /></details></>}
            <Button type="button" variant="outline" onClick={() => setView('guide')}>Continue in Guide</Button>
          </div>}
          {tripId && view !== 'plan' && <>
            {itinerary.isPending && <p role="status" className="mt-2 text-sm text-slate-600">Loading trip days…</p>}{itinerary.isError && <p role="alert" className="mt-2 text-sm text-red-700">Trip days could not load. <Button variant="outline" size="sm" onClick={() => void itinerary.refetch()}>Try again</Button></p>}
            {currentDay?.items.length ? <ol className="mt-4 space-y-2">{currentDay.items.map((stop, index) => <li key={stop.id} className={`flex gap-3 rounded-xl p-3 ${selectedMapId === stop.id ? 'bg-sky-50 ring-1 ring-sky-300' : 'bg-slate-50'}`}><span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{index + 1}</span><div className="min-w-0 flex-1"><p className="font-semibold text-slate-900">{stop.title}{stop.is_fixed ? ' · user-reported fixed plan' : ''}</p><p className="text-sm text-slate-600">{stop.start_time?.slice(0, 5) ?? 'Time not set'}{stop.duration_minutes ? ` · ${stop.duration_minutes} min` : ''}</p><div className="mt-2 flex flex-wrap gap-2">{stop.place_latitude !== null && stop.place_longitude !== null && <Button type="button" size="sm" variant="outline" onClick={() => { setSelectedMapId(stop.id); setView('map') }}>View {stop.title} on map</Button>}<Button type="button" size="sm" variant="outline" disabled={markFixed.isPending || !stop.start_time || !stop.duration_minutes} onClick={() => { if (stop.is_fixed && !window.confirm(`Remove the fixed-plan label from ${stop.title}? This does not change a booking.`)) return; markFixed.mutate(stop) }}>{stop.is_fixed ? 'Make flexible' : 'Mark as fixed plan'}</Button></div></div></li>)}</ol> : currentDay ? <p className="mt-3 rounded-xl bg-sky-50 p-4 text-sm text-slate-700">No stops on this day yet.</p> : itinerary.data?.days.length === 0 ? <p className="mt-3 text-sm text-slate-600">Add a day in My Trips to start planning.</p> : null}
            {markFixed.isError && <p role="alert" className="mt-2 text-sm text-red-700">{markFixed.error.message} The fixed-plan label was not changed.</p>}
          </>}
          {savedNotice && <p role="status" className="mt-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{savedNotice}</p>}
          {tripId && mountedPlanTripId === tripId && <div className={view === 'plan' ? '' : 'hidden'}><TripDetailsPage key={tripId} session={session} workspaceTripId={tripId} workspaceDayId={currentDay?.id} onWorkspaceMapSelect={id => { setSelectedMapId(id); setView('map') }} onWorkspaceDayChange={id => setSearchParams({ trip: tripId, day: id })} /></div>}{proposal && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-950">Proposed change</h3><span className="rounded-full bg-white px-2 py-1 text-xs font-medium text-amber-900">Preview · not applied</span></div><p className="mt-1 text-xs text-slate-600">Available until {new Date(proposal.expires_at).toLocaleTimeString()}. Check opening hours before visiting.</p>{proposalExpired && <p role="status" className="mt-2 text-sm text-amber-900">This preview expired. Generate a fresh proposal before confirming.</p>}<ol className="mt-3 space-y-2">{proposal.items.map(stop => <li key={stop.favorite_id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold text-slate-900">{stop.start_time} · {stop.name}</p><p className="text-slate-600">{stop.duration_minutes} min{stop.address ? ` · ${stop.address}` : ''}</p></li>)}</ol><div className="mt-4 grid gap-2"><Button type="button" disabled={apply.isPending || proposalExpired} onClick={() => apply.mutate(proposal.id)} className="bg-[#075b60] text-white hover:bg-[#074a4f]">{apply.isPending ? 'Adding to trip…' : 'Confirm and add to trip'}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { forgetProposal(session.user.id, 'itinerary'); setProposal(null); apply.reset(); checkProposal.reset() }}>Discard preview</Button></div>{apply.isError && <div role="alert" className="mt-2 text-sm text-red-700"><p>{apply.error.message} The result may have been saved; check it before generating a new plan.</p><Button type="button" size="sm" variant="outline" className="mt-2" disabled={checkProposal.isPending} onClick={() => checkProposal.mutate(proposal.id)}>Check save status</Button></div>}{checkProposal.isError && <p role="alert" className="mt-2 text-sm text-red-700">Could not check this proposal. Try again before creating another.</p>}</div>}
        </section>
        <section className={`${view === 'map' ? 'block' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`} aria-label="Day map"><div className="p-4"><h2 className="font-bold text-slate-950">{verifiedPreview && !tripId ? 'Destination map' : 'Day map'}</h2><p className="text-sm text-slate-600">{verifiedPreview && !tripId ? currentPreviewRoute ? `${(currentPreviewRoute.distanceMeters / 1000).toFixed(1)} km · ${Math.round(currentPreviewRoute.durationSeconds / 60)} min walking via Mapbox · unsaved preview` : `Browse real places near ${verifiedPreview.destination.name}.` : walking.data?.route ? `${(walking.data.route.distanceMeters / 1000).toFixed(1)} km · ${Math.round(walking.data.route.durationSeconds / 60)} min walking via Mapbox for saved stops` : 'A walking route appears when the day has two mapped stops.'}</p>{proposal && <p className="mt-1 text-xs text-amber-800">Proposed markers are shown for review. The route will be recalculated after confirmation.</p>}</div>{mapPlaces.length ? <div className="h-[55dvh] min-h-72 lg:h-[min(65dvh,36rem)]"><Suspense fallback={<p role="status" className="p-4">Loading map…</p>}><MapboxMap renderSelectedPlace={place => <MapPlaceCard session={session} name={place.name} placeId={!tripId ? place.id : mappedStops.find(stop => stop.id === place.id)?.external_place_id} />} center={verifiedPreview && !tripId ? [verifiedPreview.destination.longitude, verifiedPreview.destination.latitude] : [mapPlaces[0].longitude, mapPlaces[0].latitude]} places={mapPlaces} selectedId={selectedMapId} onSelect={setSelectedMapId} onCenterChange={() => undefined} route={verifiedPreview && !tripId ? currentPreviewRoute?.geometry : walking.data?.route?.geometry} /></Suspense></div> : <div className="grid h-48 place-items-center bg-sky-50 p-5 text-center text-sm text-slate-600">{verifiedPreview && !tripId ? 'Choose verified places with your guide to see them on the map.' : 'Choose a trip day with real places to see them on the map.'}</div>}{selectedPhotoPlace && <div className="border-t border-slate-200 p-3"><PlacePhoto session={session} placeId={selectedPhotoPlace.placeId} name={selectedPhotoPlace.name} className="h-40 rounded-lg" /><p className="mt-2 text-sm font-semibold text-slate-900">{selectedPhotoPlace.name}</p></div>}{walking.isError && <p role="alert" className="p-3 text-sm text-red-700">Walking route unavailable. <Button variant="outline" size="sm" onClick={() => void walking.refetch()}>Try again</Button></p>}<p className="p-3 text-xs text-slate-500">Place data: © OpenStreetMap contributors · Geoapify. Map: © Mapbox.</p></section>
      </div>
    </div>
  </div>
}
