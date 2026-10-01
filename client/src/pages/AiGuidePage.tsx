import { TripDayReview } from '../components/TripDayReview'
import { tripDayIntent } from '../lib/trip-day-intent'
import { resolveSavedRequest } from '../lib/saved-request-routing'
import { pendingPreferences, pendingReply, correctPendingDays, type PendingSavedRequest } from '../lib/pending-saved-request'
import { placeGuideTarget } from '../lib/place-guide-question'
import { NewTripOriginPicker, type DraftOrigin } from '../components/NewTripOriginPicker'
import { displayDate } from '../lib/presentation'
import { JourneyGuide, type JourneyGuideHandle } from '../components/JourneyGuide'
import { WalkingDirections } from '../components/WalkingDirections'
import { ReadAloudButton, VoiceInputButton } from '../components/VoiceControls'
import { TripDetailsPage } from './TripDetailsPage'
import { MapPlaceCard } from '../components/MapPlaceCard'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type SetStateAction } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { AssistantReply } from '../components/AssistantReply'
import { TripBrief, type TripBriefValue } from '../components/TripBrief'
import { isCountryName, TripDestinationPreview, type VerifiedTripPreview } from '../components/TripDestinationPreview'
import { TripPlaceDiscovery, type DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { NewTripDayPreview, initialDayPlanSettings, reviseNewTripDayPreview, reviewNewTripDayPreview, type DayPlanPreview, type DayPlanSettings } from '../components/NewTripDayPreview'
import { NewTripConfirmation } from '../components/NewTripConfirmation'
import { TripItineraryEditor, validateEditableTripPlans } from '../components/TripItineraryEditor'
import { ProposalRecovery } from '../components/ProposalRecovery'
import { SavedDayRevision } from '../components/SavedDayRevision'
import { FixedCommitmentResolver, resolvedFixedStops, type FixedChoice } from '../components/FixedCommitmentResolver'
import { PlacePhoto } from '../components/PlacePhoto'
import { TripOriginPicker } from '../components/TripOriginPicker'
import { forgetProposal, rememberProposal } from '../services/proposal-recovery'
import { ApiRequestError, authenticatedRequest } from '../services/authenticated-api'
import { placeSuggestionReason } from '../lib/place-suggestion'
import { buildAutomaticTripPlan } from '../lib/automatic-trip-plan'
import { replaceTripPlace } from '../lib/replace-trip-place'
import { dayReplanInterests, isDayReplanRequest, isTripWideCorrection, requestedTripDay, tripWideStopTarget } from '../lib/guide-request-routing'
import { savedPlaceAdditionCategory, type SavedPlaceCategory } from '../lib/saved-place-addition'
import { delegatesSavedPlanning, approvesSavedPlan, isSavedDayPlanningRequest, requestedSavedDays } from '../lib/saved-day-request'
import { placesForGuidedDay } from '../lib/guided-day-allocation'
import { translatePlanningQuestion, useLanguage } from '../lib/language'
import { useUiCopy } from '../lib/ui-copy'
import { listAllTrips, tripRequest, type Trip } from '../services/trips'
import type { MapPlace, MapRoute } from '../components/MapboxMap'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))

type Message = { role: 'user' | 'assistant'; content: string; sequence?: number; clarificationTaskId?: number }
type BriefTurn = { question: string; answer: string; sequence?: number; clarificationTaskId?: number }
type Stop = { id: string; title: string; start_time: string | null; duration_minutes: number | null; place_latitude: number | null; place_longitude: number | null; external_place_id?: string | null; is_fixed?: boolean }
type Day = { id: string; date: string; day_number: number; items: Stop[] }
type Proposal = { id: string; trip_id?: string; expires_at: string; items: { day_id?: string; favorite_id: string; name: string; address: string | null; latitude: number | null; longitude: number | null; start_time: string; duration_minutes: number }[] }
type Route = { geometry: MapRoute; distanceMeters: number; durationSeconds: number }
type SavedSuggestedPlace = { id: string; name: string; address: string | null; attribution: string }
type SavedPlace = { external_place_id: string; name: string; latitude: number; longitude: number; category: string | null; address: string | null }
type SavedPlanVisit = { item_id?: string | null; place_id: string; name: string; start_time: string; duration_minutes: number; role: string }
type SavedPlan = { id: string; trip_id: string; expires_at: string; days: { day_id: string; day_date: string; items: SavedPlanVisit[]; full_schedule: SavedPlanVisit[]; schedule_review: { note: string }; retained_stop_count: number; availability_notice?: string | null }[] }
function finishedChoosingPlaces(message: string) {
  return /^(?:(?:that(?:'s| is| should be)? (?:enough|good|fine|it|all)|it(?:'s| is) enough)(?: for now)?|(?:no|don't need) more(?: (?:places|stops|choices))?|no thanks|i(?:'m| am) (?:done|all set)|(?:we(?:'re| are) done)|all set|done choosing|i like it (?:that|this) way|enough(?: for now)?)[.!\s]*$/i.test(message)
}
function asksNextStep(message: string) {
  return /^(?:what(?:'s| is) (?:my|the) next step|what (?:should|do) i do next|what next)[?!.\s]*$/i.test(message)
}
function nearPreview(place: SavedPlace, destination: VerifiedTripPreview['destination']) {
  const rad = Math.PI / 180
  const a = Math.sin((place.latitude - destination.latitude) * rad / 2) ** 2 + Math.cos(place.latitude * rad) * Math.cos(destination.latitude * rad) * Math.sin((place.longitude - destination.longitude) * rad / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) <= 25
}

export function AiGuidePage({ session }: { session: Session }) {
  const { language, t } = useLanguage()
  const text = useUiCopy()
  const queryClient = useQueryClient()
  const journeyGuide = useRef<JourneyGuideHandle>(null)
  const [guideStopId, setGuideStopId] = useState<string | null>(null)
  const [journeyActive, setJourneyActive] = useState(false)
  const [journeyBusy, setJourneyBusy] = useState(false)
  const [directionsTargetId, setDirectionsTargetId] = useState<string | null>(null)
  const keepDirectionsForCurrentStop = useCallback((id: string | null) => setDirectionsTargetId(previous => previous && previous !== id ? null : previous), [])
  const [searchParams, setSearchParams] = useSearchParams()
  const [tripId, setTripId] = useState(() => searchParams.get('trip') ?? '')
  const [dayId, setDayId] = useState(() => searchParams.get('day') ?? '')
  useEffect(() => setDirectionsTargetId(null), [tripId, dayId])
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const savedPreviewSelection = useRef({ tripId, dayId })
  savedPreviewSelection.current = { tripId, dayId }
  const [dayChange, setDayChange] = useState<{ date: string; key: number } | null>(null)
  const [daySaving, setDaySaving] = useState(false)
  const [recoveryBlocked, setRecoveryBlocked] = useState(false)
  useEffect(() => setDayChange(null), [tripId])
  const [savedPlan, setSavedPlan] = useState<SavedPlan | null>(null)
  const [pendingTask, setPendingTask] = useState<PendingSavedRequest | null>(null)
  const pendingTaskRef = useRef<PendingSavedRequest | null>(null)
  const pendingTaskSequence = useRef(0)
  function updatePendingTask(task: PendingSavedRequest | null) { pendingTaskRef.current = task; setPendingTask(task) }
  const prepareSavedDay = useMutation({
    mutationFn: async (task: PendingSavedRequest) => {
      if (!task.dayIds.length) throw new Error(text('That day is not in this trip. Choose one of the trip days shown above.'))
      return authenticatedRequest<{ proposal: SavedPlan }>(session, '/api/ai/itinerary/day-proposals', { method: 'POST', body: JSON.stringify({ trip_id: task.tripId, day_ids: task.dayIds, preferences: pendingPreferences(task) }) })
    },
    onSuccess: ({ proposal: result }, task) => {
      if (pendingTaskRef.current?.id !== task.id || savedPreviewSelection.current.tripId !== task.tripId) return
      updatePendingTask({ ...task, phase: 'review' })
      setSavedPlan(result); setDraft(''); setView('guide')
      rememberProposal(session.user.id, { kind: 'saved-plan', id: result.id, tripId: task.tripId })
      setMessages(previous => [...previous, { role: 'assistant', content: text('Ready to review: I found verified places and prepared their visit times. Nothing is saved yet. Review the proposal below, then confirm or discard it.') }])
    },
    onError: (error, task) => {
      if (pendingTaskRef.current?.id !== task.id || savedPreviewSelection.current.tripId !== task.tripId) return
      const clarification = error instanceof ApiRequestError && error.code === 'SAVED_DAY_CLARIFICATION'
      updatePendingTask({ ...task, phase: clarification ? 'clarifying' : 'failed' })
      setMessages(previous => {
        const reply: Message = { role: 'assistant', content: error.message, ...(clarification ? { clarificationTaskId: task.id } : {}) }
        const last = previous.at(-1)
        return last?.role === 'assistant' && last.content === reply.content ? [...previous.slice(0, -1), reply] : [...previous, reply]
      })
    },
  })
  function requestSavedPlan(preferences: string, targetDayIds?: string[]) {
    const task: PendingSavedRequest = { id: ++pendingTaskSequence.current, tripId, dayIds: targetDayIds ?? requestedSavedDays(preferences, itinerary.data?.days ?? [], dayId).map(day => day.id), original: preferences, answers: [], phase: 'finding' }
    updatePendingTask(task); prepareSavedDay.mutate(task)
  }
  function continueSavedPlan(task: PendingSavedRequest) {
    const next = { ...task, id: ++pendingTaskSequence.current, phase: 'finding' as const }
    updatePendingTask(next); prepareSavedDay.reset(); prepareSavedDay.mutate(next)
  }
  useEffect(() => { updatePendingTask(null); prepareSavedDay.reset() }, [tripId])
  const savedApplyLock = useRef(false)
  const savedPlanRef = useRef(savedPlan)
  savedPlanRef.current = savedPlan
  const savePreparedPlan = useMutation({
    mutationFn: (proposalId: string) => authenticatedRequest<{ proposal: { trip_id: string } }>(session, `/api/ai/itinerary/day-proposals/${proposalId}/apply`, { method: 'POST' }),
    onSettled: () => { savedApplyLock.current = false },
    onSuccess: async (result, proposalId) => {
      forgetProposal(session.user.id, 'saved-plan', proposalId)
      if (savedPlanRef.current?.id !== proposalId || savedPreviewSelection.current.tripId !== result.proposal.trip_id) { await queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, result.proposal.trip_id] }); return }
      updatePendingTask(null); setSavedPlan(null); setDraft('')
      setMessages(previous => [...previous, { role: 'assistant', content: text('The reviewed places and visit times are saved. You can see them in Plan.') }])
      await queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, result.proposal.trip_id] })
      await queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] })
      await queryClient.invalidateQueries({ queryKey: ['journey', session.user.id, result.proposal.trip_id] })
    },
  })
  const checkSavedPlan = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: { id: string; trip_id: string; status: 'pending' | 'applied'; expires_at: string } }>(session, `/api/ai/itinerary/day-proposals/${id}`),
    onSuccess: async ({ proposal: result }) => {
      if (savedPlanRef.current?.id !== result.id || savedPreviewSelection.current.tripId !== result.trip_id) return
      if (result.status === 'applied') {
        forgetProposal(session.user.id, 'saved-plan', result.id)
        updatePendingTask(null); setSavedPlan(null); savePreparedPlan.reset()
        setMessages(previous => [...previous, { role: 'assistant', content: text('The reviewed places and visit times are saved. You can see them in Plan.') }])
        await Promise.all([queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, result.trip_id] }), queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['journey', session.user.id, result.trip_id] })])
      } else {
        setSavedPlan(previous => previous ? { ...previous, expires_at: result.expires_at } : null)
        savePreparedPlan.reset()
      }
    },
  })
  function confirmSavedPlan() {
    const plan = savedPlanRef.current
    if (!plan || savedApplyLock.current || savePreparedPlan.isError || checkSavedPlan.isPending || !Number.isFinite(Date.parse(plan.expires_at)) || Date.parse(plan.expires_at) <= Date.now()) return
    savedApplyLock.current = true
    savePreparedPlan.mutate(plan.id)
  }
  useEffect(() => { setSavedPlan(null); prepareSavedDay.reset(); savePreparedPlan.reset(); checkSavedPlan.reset() }, [tripId, dayId])
  const [clockNow, setClockNow] = useState(Date.now())
  const [draft, setDraft] = useState('')
  const [composerMode, setComposerMode] = useState<'planning' | 'question' | 'revision'>('planning')
  const originDetailsRef = useRef<HTMLDetailsElement>(null)
  const [planningStyle, setPlanningStyle] = useState<'automatic' | 'guided'>('automatic')
  const sequence = useRef(0)
  const [messages, setRawMessages] = useState<Message[]>([])
  function setMessages(update: SetStateAction<Message[]>) {
    const order = sequence.current += 1000
    setRawMessages(previous => {
      const next = typeof update === 'function' ? update(previous) : update
      let withinOrder = 0
      return next.map(item => item.sequence === undefined ? { ...item, sequence: order + withinOrder++ } : item)
    })
  }
  const [journeyStartedAt, setJourneyStartedAt] = useState<number | null>(null)
  const messageCount = useRef(0)
  messageCount.current = messages.length
  const handleJourneyActive = useCallback((active: boolean) => {
    setJourneyActive(active)
    if (active) {
      setJourneyStartedAt(previous => previous ?? messageCount.current)
      placeSearchId.current += 1
      setSavedSuggestions([])
    }
  }, [])
  const [savedSuggestions, setSavedSuggestions] = useState<SavedSuggestedPlace[]>([])
  const placeSearchId = useRef(0)
  const [savedSuggestionPage, setSavedSuggestionPage] = useState(0)
  const [savedRevisionRequest, setSavedRevisionRequest] = useState<{ text: string; id: number; dayId?: string; journeyOnly?: boolean } | null>(null)
  const [view, setViewState] = useState<'guide' | 'plan' | 'map'>(() => searchParams.get('view') === 'map' ? 'map' : searchParams.get('view') === 'plan' ? 'plan' : 'guide')
  function setView(next: 'guide' | 'plan' | 'map') { setViewState(next); setSearchParams(previous => { const value = new URLSearchParams(previous); value.set('view', next); return value }, { replace: true }) }
  useEffect(() => { const next = searchParams.get('view'); setViewState(next === 'plan' || next === 'map' ? next : 'guide') }, [searchParams])
  const [mountedPlanTripId, setMountedPlanTripId] = useState<string | null>(() => ['plan', 'map'].includes(searchParams.get('view') ?? '') ? searchParams.get('trip') : null)
  useEffect(() => { if ((view === 'plan' || view === 'map') && tripId) setMountedPlanTripId(tripId) }, [view, tripId])
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)
  const dayPlaceSelections = useRef(new Map<string, string | null>())
  function selectWorkspacePlace(id: string | null) { if (tripId && dayId) dayPlaceSelections.current.set(`${tripId}:${dayId}`, id); setSelectedMapId(id) }
  useEffect(() => { if (tripId) setSelectedMapId(dayPlaceSelections.current.get(`${tripId}:${dayId}`) ?? null) }, [tripId, dayId])
  const [savedNotice, setSavedNotice] = useState('')
  const [originRequest, setOriginRequest] = useState('')
  const [tripBrief, setTripBrief] = useState<TripBriefValue | null>(null)
  const [briefQuestions, setBriefQuestions] = useState<string[]>([])
  const [autoPreferencesAnswered, setAutoPreferencesAnswered] = useState(false)
  const [walkingChoicePending, setWalkingChoicePending] = useState(false)
  const awaitingAutoPreferences = planningStyle === 'automatic' && Boolean(tripBrief?.destination && tripBrief.start_date && tripBrief.end_date) && !tripBrief?.interests.length && !autoPreferencesAnswered
  const totalStopCountUnresolved = tripBrief?.total_stops != null && (!tripBrief.start_date || !tripBrief.end_date || !tripBrief.stops_per_day || tripBrief.stops_per_day * ((Date.parse(tripBrief.end_date) - Date.parse(tripBrief.start_date)) / 86400000 + 1) !== tripBrief.total_stops)
  const countQuestions = totalStopCountUnresolved && !briefQuestions.some(question => question.startsWith('You asked for')) ? [`You asked for ${tripBrief.total_stops} stops for the whole trip. How would you like to split them across the days?`] : []
  const requiredBriefQuestions = planningStyle === 'automatic'
    ? [...briefQuestions.filter(question => !question.startsWith('Which trip day')), ...countQuestions, ...(awaitingAutoPreferences ? ['What would you like to see or eat? You can also say surprise me.'] : [])]
    : [...briefQuestions.filter(question => !question.startsWith('Which trip day')), ...countQuestions]
  const [briefTurns, setRawBriefTurns] = useState<BriefTurn[]>([])
  function setBriefTurns(update: SetStateAction<BriefTurn[]>) {
    const order = sequence.current += 1000
    setRawBriefTurns(previous => {
      const next = typeof update === 'function' ? update(previous) : update
      let withinOrder = 0
      return next.map(item => item.sequence === undefined ? { ...item, sequence: order + withinOrder++ } : item)
    })
  }
  const planningHistory = [
    ...briefTurns.map(turn => ({ kind: 'brief' as const, sequence: turn.sequence ?? 0, turn })),
    ...messages.map(message => ({ kind: 'message' as const, sequence: message.sequence ?? 0, message })),
  ].sort((left, right) => left.sequence - right.sequence)
  const [verifiedPreview, setVerifiedPreview] = useState<VerifiedTripPreview | null>(null)
  const countryDestinationPending = Boolean(!tripId && tripBrief && isCountryName(tripBrief.destination) && !verifiedPreview)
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
  const scrollConversationToEnd = useCallback(() => {
    const pane = conversationScroll.current
    if (pane) pane.scrollTop = pane.scrollHeight
  }, [])
  function changeDayPlans(plans: DayPlanPreview[]) { forgetProposal(session.user.id, 'new-trip'); setDayPlans(plans) }
  function clearDiscovery() { originReview.reset(); forgetProposal(session.user.id, 'new-trip'); setVerifiedPreview(null); setDiscoveryOptions([]); setAiPlaces([]); setAiPlaceOffset(0); setIncludedPlaces([]); setNewDayPreview(null); setDayPlans([]); setDaySettings({}); setFixedChoices([]); setSelectedMapId(null) }
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 'all'],
    queryFn: () => listAllTrips(session),
  })
  const selectedTrip = trips.data?.find(trip => trip.id === tripId)
  const origin = useQuery({ queryKey: ['trip-origin', session.user.id, tripId], queryFn: () => authenticatedRequest<{ origin: { name: string; latitude: number; longitude: number; return_to_origin?: boolean } | null }>(session, `/api/trips/${tripId}/origin`), enabled: Boolean(tripId), retry: false })
  const savedPlaces = useQuery({ queryKey: ['favorites', session.user.id, 'planning'], queryFn: () => authenticatedRequest<{ favorites: SavedPlace[] }>(session, '/api/favorites?page=1'), enabled: Boolean(!tripId && verifiedPreview) })
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, tripId],
    queryFn: () => tripRequest<{ days: Day[]; trip: Trip }>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const currentDay = itinerary.data?.days.find(day => day.id === dayId) ?? itinerary.data?.days[0]
  useEffect(() => { if (tripId && !dayId && !searchParams.get('day') && itinerary.data?.days[0]) setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('trip', tripId); next.set('day', previous.get('journey') === 'start' ? (itinerary.data!.days.find(day => day.items.length > 0) ?? itinerary.data!.days[0]).id : itinerary.data!.days[0].id); return next }, { replace: true }) }, [tripId, dayId, searchParams, itinerary.data?.days, setSearchParams])
  const selectedDayPlan = dayPlans.find(plan => plan.day_date === (tripBrief?.selected_day ?? verifiedPreview?.days[0]?.date))
  const activeDayDate = tripBrief?.selected_day ?? verifiedPreview?.days[0]?.date
  const activeDaySettings = activeDayDate ? daySettings[activeDayDate] ?? initialDayPlanSettings(tripBrief?.interests ?? [], tripBrief?.pace ?? null) : null
  const revisionTarget = newDayPreview ?? selectedDayPlan ?? null
  const revisionState = useRef({ newDayPreview, dayPlans })
  revisionState.current = { newDayPreview, dayPlans }
  const fixedStops = tripBrief ? resolvedFixedStops(tripBrief, includedPlaces, fixedChoices) : []
  const guidedUnplannedPlaces = includedPlaces.filter(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id)))
  const guidedDayPlaces = verifiedPreview && activeDayDate ? placesForGuidedDay(guidedUnplannedPlaces, activeDayDate, verifiedPreview.days.map(day => day.date), dayPlans.map(plan => plan.day_date), fixedStops ?? []) : []
  const fixedPlansReady = fixedStops !== null && fixedStops.every(fixed => dayPlans.some(plan => plan.day_date === fixed.day_date && plan.items.some(item => item.place_id === fixed.place_id && item.start_time === fixed.start_time && item.duration_minutes === fixed.duration_minutes && item.is_fixed)))
  const currentPreviewRoute = selectedDayPlan?.route ?? newDayPreview?.route
  const mappedStops = currentDay?.items.filter(stop => stop.place_latitude !== null && stop.place_longitude !== null) ?? []
  const directionsTarget = mappedStops.find(stop => stop.id === directionsTargetId)
  const previewStops = selectedDayPlan?.items ?? newDayPreview?.items ?? []
  const mapPlaces: MapPlace[] = [
    ...(!tripId && verifiedPreview?.origin ? [{ id: 'draft-origin', name: `Start: ${verifiedPreview.origin.name}`, latitude: verifiedPreview.origin.latitude, longitude: verifiedPreview.origin.longitude, kind: verifiedPreview.origin.return_to_origin ? 'origin-finish' as const : 'origin' as const }] : []),
    ...(tripId && origin.data?.origin ? [{ id: 'trip-origin', name: `Start: ${origin.data.origin.name}`, latitude: origin.data.origin.latitude, longitude: origin.data.origin.longitude, kind: origin.data?.origin?.return_to_origin ? 'origin-finish' as const : 'origin' as const }] : []),
    ...mappedStops.map((stop, index) => ({ number: currentDay!.items.findIndex(item => item.id === stop.id) + 1, id: stop.id, name: stop.title, latitude: stop.place_latitude!, longitude: stop.place_longitude!, kind: origin.data?.origin && !origin.data.origin.return_to_origin && index === mappedStops.length - 1 ? 'finish' as const : undefined })),
    ...(proposal?.items ?? []).filter(stop => stop.latitude !== null && stop.longitude !== null).map(stop => ({ id: stop.favorite_id, name: stop.name, latitude: stop.latitude!, longitude: stop.longitude! })),
    ...(!tripId ? [...previewStops, ...includedPlaces.filter(place => !previewStops.some(item => item.place_id === place.id) && !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id))), ...discoveryOptions.filter(place => !includedPlaces.some(item => item.id === place.id))].map(place => ({ id: 'place_id' in place ? place.place_id : place.id, name: place.name, latitude: place.latitude, longitude: place.longitude, ...('place_id' in place ? { number: previewStops.findIndex(item => item.place_id === place.place_id) + 1, kind: verifiedPreview?.origin && !verifiedPreview.origin.return_to_origin && previewStops.at(-1)?.place_id === place.place_id ? 'finish' as const : undefined } : {}) })) : []),
  ]
  const availableAiPlaces = aiPlaces.filter(place => !includedPlaces.some(item => item.id === place.id))
  const walking = useQuery({
    queryKey: ['walking-route', session.user.id, tripId, dayId, itinerary.data?.trip?.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: Route | null }>(session, `/api/trips/${tripId}/days/${dayId}/route`, { signal }),
    enabled: Boolean(tripId && dayId && (mappedStops.length >= 2 || (origin.data?.origin && mappedStops.length >= 1))), retry: false,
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
        message, language, ...(tripId ? { trip_id: tripId, ...(dayId ? { day_id: dayId } : {}) } : {}),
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
    if (tripBrief && (value.pace !== tripBrief.pace || value.stops_per_day !== tripBrief.stops_per_day || value.total_stops !== tripBrief.total_stops || value.max_walking_km !== tripBrief.max_walking_km || JSON.stringify(value.interests) !== JSON.stringify(tripBrief.interests))) { changeDayPlans([]); setDaySettings({}) }
    if (value.selected_day !== tripBrief?.selected_day) setSelectedMapId(null)
    setTripBrief(value)
    setBriefQuestions([])
  }
  const originReview = useMutation({
    mutationFn: async ({ trip, plans }: { trip: VerifiedTripPreview; plans: DayPlanPreview[] }) => {
      const reviewed: DayPlanPreview[] = []
      for (const plan of plans) reviewed.push((await reviewNewTripDayPreview(session, trip, plan, daySettings[plan.day_date] ?? initialDayPlanSettings(tripBrief?.interests ?? [], tripBrief?.pace ?? null))).preview)
      return reviewed
    },
    onSuccess: (plans, input) => { if (JSON.stringify(verifiedPreview?.origin) !== JSON.stringify(input.trip.origin)) return; changeDayPlans(plans); setNewDayPreview(null) },
  })
  function changeDraftOrigin(value: DraftOrigin | null) {
    if (!verifiedPreview || automaticPlan.isPending || originReview.isPending) return
    const next = { ...verifiedPreview, origin: value }
    const existing = dayPlans.length ? dayPlans : newDayPreview ? [newDayPreview] : []
    automaticAttempt.current = ''
    setVerifiedPreview(next)
    setNewDayPreview(null)
    changeDayPlans(existing.map(plan => ({ ...plan, origin: value, route: null, route_unavailable: true, schedule_review: undefined })))
    setSelectedMapId(null)
    if (existing.length) originReview.mutate({ trip: next, plans: existing })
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
      if (tripBrief && (next.pace !== tripBrief.pace || next.stops_per_day !== tripBrief.stops_per_day || next.total_stops !== tripBrief.total_stops || next.max_walking_km !== tripBrief.max_walking_km || JSON.stringify(next.interests) !== JSON.stringify(tripBrief.interests))) { changeDayPlans([]); setDaySettings({}) }
      setTripBrief(next)
      if (next.destination && next.start_date && next.end_date && next.max_walking_km == null && (planningStyle === 'guided' || next.interests.length > 0 || autoPreferencesAnswered || awaitingAutoPreferences)) setWalkingChoicePending(true)
      else if (walkingChoicePending) setWalkingChoicePending(false)
      setBriefTurns(previous => [...previous, { question: tripBrief ? countryDestinationPending ? t('countryNeedsCity').replace('{country}', tripBrief.destination ?? '') : requiredBriefQuestions[0] ?? (walkingChoicePending && verifiedPreview ? 'How much would you like to walk?' : 'Brief update') : 'Trip description', answer: message }])
      setBriefQuestions(result.questions)
      setDraft('')
      setView('guide')
    },
  })
  const automaticPlan = useMutation({
    mutationFn: ({ trip, interests, pace, fixed, target, walking }: { trip: VerifiedTripPreview; interests: string[]; pace: TripBriefValue['pace']; fixed: NonNullable<typeof fixedStops>; target?: number; walking?: number | null }) => {
      if (totalStopCountUnresolved) throw new Error('Choose how to split your whole-trip stop count before drafting.')
      return buildAutomaticTripPlan(session, trip, interests, pace, fixed, [], target, [], {}, walking ?? 4)
    },
    onSuccess: (result, input) => {
      if (totalStopCountUnresolved) return
      if (!verifiedPreview || JSON.stringify(verifiedPreview.origin) !== JSON.stringify(input.trip.origin) || verifiedPreview.destination.id !== input.trip.destination.id || verifiedPreview.days[0].date !== input.trip.days[0].date || verifiedPreview.days.at(-1)?.date !== input.trip.days.at(-1)?.date || JSON.stringify(tripBrief?.interests) !== JSON.stringify(input.interests) || tripBrief?.pace !== input.pace || (tripBrief?.stops_per_day ?? undefined) !== input.target || (tripBrief?.max_walking_km ?? null) !== (input.walking ?? null) || JSON.stringify(fixedStops) !== JSON.stringify(input.fixed)) return
      setIncludedPlaces(result.places)
      setDayPlans(result.plans)
      setNewDayPreview(null)
      setComposerMode(result.plans.length ? 'revision' : 'planning')
      setMessages(previous => [...previous, { role: 'assistant', content: result.plans.length === 0 ? (result.availability_notice ?? 'No verified places were found. Try another area.') : `${result.availability_notice ? result.availability_notice + ' ' : ''}I drafted ${result.plans.length} day${result.plans.length === 1 ? '' : 's'} using ${result.places.length} verified places. ${result.plans.some(plan => plan.reduced_for_walking) ? 'I included fewer sights on some days to fit the verified walking route and available time. ' : ''}${result.balance_notice ? result.balance_notice + ' ' : ''}${result.plans.some(plan => plan.provisional_schedule) ? 'Visit times are provisional; check them in Plan. ' : ''}${result.plans.some(plan => plan.schedule_review?.status === 'unverified') ? 'Some days need a walking review. The review card below shows the distances and your options. ' : ''} Review the stops and route in Plan. Tell me what to change for the selected day before saving.` }])
    },
  })
  const replanTripInGuide = useMutation({
    mutationFn: ({ trip, current, target, fixed }: { request: string; trip: VerifiedTripPreview; current: DayPlanPreview[]; target: number; fixed: NonNullable<typeof fixedStops> }) => buildAutomaticTripPlan(session, trip, tripBrief?.interests ?? [], tripBrief?.pace ?? null, fixed, [], target, current.flatMap(plan => plan.items.length <= target ? plan.items.map(item => ({ day_date: plan.day_date, place_id: item.place_id })) : []), daySettings, tripBrief?.max_walking_km ?? 4),
    onSuccess: (result, variables) => {
      if (JSON.stringify(revisionState.current.dayPlans) !== JSON.stringify(variables.current)) return
      setIncludedPlaces(result.places)
      changeDayPlans(result.plans)
      setNewDayPreview(null)
      setTripBrief(previous => previous ? { ...previous, stops_per_day: variables.target } : previous)
      setMessages(previous => [...previous, { role: 'user', content: variables.request }, { role: 'assistant', content: result.plans.length === 0 ? (result.availability_notice ?? 'No verified places were found. Try another area.') : `${result.availability_notice ? result.availability_notice + ' ' : ''}I drafted ${result.plans.length} days with ${variables.target} verified places each, keeping your existing stops on their days. ${result.plans.some(plan => plan.provisional_schedule) ? 'Some times are provisional. ' : ''}Review the new times and walking routes in Plan before saving.` }])
      setDraft('')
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
    mutationFn: ({ category }: { category: SavedPlaceCategory; message: string; requestId: number }) => authenticatedRequest<{ places: SavedSuggestedPlace[] }>(session, `/api/places/trip/${tripId}?category=${category}`),
    onSuccess: (result, input) => {
      if (input.requestId !== placeSearchId.current) return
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
    discoverSavedPlaces.mutate({ message, category, requestId: ++placeSearchId.current })
  }
  function closePlaceChoices(message = "That's enough places for now") {
    placeSearchId.current += 1
    discoverSavedPlaces.reset()
    setSavedSuggestions([])
    setSavedSuggestionPage(0)
    setDraft('')
    setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: journeyActive
      ? 'Okay, I closed those choices. Continue from the current stop in Plan; you can ask for more places later.'
      : `Okay, I closed those choices for Day ${currentDay?.day_number ?? ''}. Review the visit times and route in Plan, then start your journey when you are ready.` }])
  }
  function renderMessage(item: Message, index: number) {
    return <div key={index} className={`max-w-[90%] whitespace-pre-wrap rounded-2xl p-4 text-sm leading-relaxed sm:max-w-[80%] ${item.role === 'user' ? 'ml-auto bg-sky-100 text-slate-900' : 'bg-slate-50 text-slate-800'}`}><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-teal-800">{text(item.role === 'user' ? 'You' : 'AI Guide')}</span>{item.role === 'assistant' ? <AssistantReply content={item.content} /> : item.content}{journeyActive && item.role === 'assistant' && <ReadAloudButton text={item.content} language={language} />}{item.clarificationTaskId === pendingTask?.id && pendingTask?.phase === 'clarifying' && <div className="mt-3 space-y-2"><p className="text-xs text-slate-600">{text('Choose a type or type your answer below.')}</p><div className="flex flex-wrap gap-2" role="group" aria-label={text('Place type choices')}>{['Sight', 'Cafe', 'Food', 'Park', 'Shopping', 'Surprise me'].map(choice => <Button key={choice} type="button" variant="outline" size="sm" disabled={chat.isPending || savePreparedPlan.isPending} onClick={() => { send(undefined, choice.toLowerCase()); document.getElementById('ai-guide-message')?.focus() }}>{text(choice)}</Button>)}<Button type="button" variant="ghost" size="sm" onClick={() => send(undefined, 'Cancel')}>{text('Cancel request')}</Button></div></div>}</div>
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
    mutationFn: async ({ current, request, trip, fixed, excluded, pace }: { current: DayPlanPreview; request: string; trip: VerifiedTripPreview; fixed: NonNullable<typeof fixedStops>; excluded: string[]; pace: TripBriefValue['pace']; otherStopCount: number }) => {
      const singleDayTrip = { ...trip, days: trip.days.filter(day => day.date === current.day_date) }
      const result = await buildAutomaticTripPlan(session, singleDayTrip, dayReplanInterests(request), pace, fixed, excluded)
      if (!result.plans[0]) throw new Error('The new day could not be planned. Your current preview is unchanged.')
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
      setWalkingChoicePending(false)
      setSavedNotice('')
      setMessages([])
      setJourneyStartedAt(null)
      setSavedSuggestions([])
      placeSearchId.current += 1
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
      placeSearchId.current += 1
      setJourneyStartedAt(null)
      setSavedRevisionRequest(null)
      generate.reset(); apply.reset()
    }
  // URL navigation is the authoritative trip/day selection; other state changes should not reset it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedTrip, linkedDay])
  useEffect(() => {
    if (tripId || planningStyle !== 'automatic' || !verifiedPreview || !tripBrief || requiredBriefQuestions.length || walkingChoicePending || fixedStops === null || dayPlans.length) return
    const key = `${JSON.stringify(verifiedPreview.origin)}:${verifiedPreview.destination.id}:${verifiedPreview.days[0].date}:${verifiedPreview.days.at(-1)?.date}:${tripBrief.interests.join(',')}:${tripBrief.pace}:${tripBrief.stops_per_day}:${tripBrief.total_stops}:${tripBrief.max_walking_km}:${JSON.stringify(fixedStops)}`
    if (automaticAttempt.current === key) return
    automaticAttempt.current = key
    automaticPlan.mutate({ trip: verifiedPreview, interests: tripBrief.interests, pace: tripBrief.pace, fixed: fixedStops, target: tripBrief.stops_per_day ?? undefined, walking: tripBrief.max_walking_km ?? null })
  // The key prevents retries caused by mutation state changes. A mode switch permits a deliberate retry.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, planningStyle, verifiedPreview, tripBrief, requiredBriefQuestions.length, dayPlans.length, walkingChoicePending, JSON.stringify(fixedStops)])
  useEffect(() => {
    const pane = conversationScroll.current
    if (pane) pane.scrollTop = pane.scrollHeight
  }, [briefTurns.length, messages.length, savedSuggestions.length, journeyActive, journeyStartedAt, verifiedPreview, automaticPlan.isPending, automaticPlan.isError])
  function send(event?: FormEvent<HTMLFormElement>, answer?: string) {
    event?.preventDefault()
    const message = (answer ?? draft).trim()
    if (!message || savePreparedPlan.isPending || daySaving || recoveryBlocked) return
    if (!tripId && /^start over[.!?\s]*$/i.test(message)) { startOver(true); return }
    if (savedPlan && savePreparedPlan.isError) { setMessages(previous => [...previous, { role: 'assistant', content: 'Check the save status below before retrying or making another change.' }]); setDraft(''); return }
    const pending = pendingTaskRef.current
    if (pending && pending.tripId === tripId && pendingReply(message) === 'cancel') {
      if (savedPlan) forgetProposal(session.user.id, 'saved-plan', savedPlan.id)
      updatePendingTask(null); prepareSavedDay.reset(); setSavedPlan(null); setDraft('')
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'I cancelled that request. Your saved trip is unchanged.' }]); return
    }
    if (savePreparedPlan.isPending) return
    if (pending && pending.tripId === tripId && pending.phase !== 'review') {
      const reply = pendingReply(message)
      if (reply === 'day') {
        const days = requestedSavedDays(message, itinerary.data?.days ?? [], dayId)
        if (!days.length) { setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'That day is not in this trip. Choose an existing trip day.' }]); setDraft(''); return }
        const corrected = correctPendingDays(pending, days.map(day => day.id))
        setMessages(previous => [...previous, { role: 'user', content: message }]); setDraft('')
        if (pending.phase === 'clarifying') { updatePendingTask(corrected); setMessages(previous => [...previous, { role: 'assistant', content: 'I updated the target day. What kind of place would you like?' }]) }
        else continueSavedPlan(corrected)
        return
      }
      if (reply === 'answer' || delegatesSavedPlanning(message)) {
        setMessages(previous => [...previous, { role: 'user', content: message }]); setDraft('')
        continueSavedPlan({ ...pending, answers: [...pending.answers, message] }); return
      }
      if (message === pending.original) {
        setDraft('')
        setMessages(previous => [...previous, { role: 'assistant', content: pending.phase === 'clarifying' ? 'I still have that request. What kind of place would you like?' : 'I still have that request. Wait for the result or retry the failed request.' }]); return
      }
      // A different question follows normal routing; keep the pending task available.
      if (!isSavedDayPlanningRequest(message)) prepareSavedDay.reset()
    }
    if (tripId && delegatesSavedPlanning(message)) {
      if (savedPlan) {
        setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'I prepared the verified stops and times below. Review them, then choose Confirm and save these stops to add them to your trip.' }])
        setDraft(''); return
      }

    }
    if (tripId && approvesSavedPlan(message)) {
      if (savedPlan) { confirmSavedPlan(); setDraft(''); return }

      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'There is no verified proposal ready to save yet. Tell me the places or mix you want and the trip days; I will prepare the exact stops and times for review.' }])
      setDraft(''); return
    }
    if (tripId && selectedTrip && itinerary.data) {
      const intent = tripDayIntent(message, itinerary.data.days, dayId, selectedTrip.end_date)
      if (intent) {
        setMessages(previous => [...previous, { role: 'user', content: message }]); setDraft('')
        if (intent.kind === 'create') {
          updatePendingTask(null); prepareSavedDay.reset(); setSavedPlan(null)
          setDayChange({ date: intent.date, key: Date.now() })
          setMessages(previous => [...previous, { role: 'assistant', content: 'Review the exact date below before adding a day or extending this trip. Nothing has changed yet.' }])
        } else if (intent.kind === 'switch') {
          if (intent.dayId) setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('day', intent.dayId!); next.delete('journey'); return next })
          else setMessages(previous => [...previous, { role: 'assistant', content: 'Choose one existing trip day. Switching days does not create a new day.' }])
        } else {
          requestSavedPlan(message, [intent.day.id])
          setMessages(previous => [...previous, { role: 'assistant', content: `Day ${intent.day.day_number} already exists and is empty. I will help choose places for it; no new day is being created.` }])
        }
        return
      }
    }
    if (tripId && currentDay) {
      const routed = resolveSavedRequest(message, itinerary.data?.days ?? [], dayId, selectedTrip?.destination_timezone)
      if (routed.error || routed.action === 'unsupported') {
        setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: routed.error ?? routed.reason ?? 'Use Plan for this change.' }]); setDraft(''); return
      }
      if (routed.action === 'question' && /\b(?:explain|tell me|history|story)\b/i.test(message) && /\bdays?\s+(?:\d+|one|two|three)|\b(?:first|second|third)\s+day\b/i.test(message) && routed.dayIds[0] !== dayId) {
        setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: routed.dayIds.length ? 'Select that day in Plan and choose Explain this place on its stop. I will keep the explanation tied to that place.' : 'That day is not in this trip. Choose an existing day and its place in Plan.' }]); setDraft(''); return
      }
      if (routed.action === 'addition') {
        setSavedPlan(null); setMessages(previous => [...previous, { role: 'user', content: message }]); setDraft('')
        requestSavedPlan(routed.text, routed.dayIds); return
      }
      if (routed.action === 'revision') {
        setSavedRevisionRequest({ text: routed.text, id: Date.now(), dayId: routed.dayIds[0], journeyOnly: journeyActive && routed.dayIds[0] === currentDay.id })
        setMessages(previous => [...previous, { role: 'user', content: message }]); setDraft(''); return
      }
      if (routed.action === 'day-plan' && routed.dayIds[0] !== dayId) {
        const target = itinerary.data?.days.find(day => day.id === routed.dayIds[0])
        setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: `Select Day ${target?.day_number} in Plan, then ask for its day plan. I have not changed either day.` }]); setDraft(''); return
      }
      if (routed.action === 'discovery' && routed.dayIds[0] !== dayId) {
        setSavedPlan(null); setMessages(previous => [...previous, { role: 'user', content: message }]); setDraft('')
        requestSavedPlan(routed.text, routed.dayIds); return
      }
      if (routed.action === 'discovery') { const category = savedPlaceAdditionCategory(routed.text); if (category) { findSavedPlaceOptions(routed.text, category); return } }
      if (routed.action === 'day-plan') {
        setMessages(previous => [...previous, { role: 'user', content: message }]); generate.mutate(routed.text); setDraft(''); return
      }
    }
    if (!tripId && verifiedPreview && planningStyle === 'guided' && /\b(?:what|which)\b.*\b(?:mean|trip day|day first)\b/i.test(message)) {
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: `I mean a day within your ${verifiedPreview.destination.name} trip. Choose Day 1, Day 2, or another date using the day buttons below. We will choose and schedule places for that day first, then continue with the other days. Use Plan for me if you want all days drafted together.` }])
      setDraft(''); return
    }
    if (/^(?:how (?:do i|to) use (?:this|the (?:ai|guide)|this (?:ai|feature))|help(?: me)?|what can (?:you|this) do)[?.!]*$/i.test(message)) {
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'Plan for me drafts all days after you describe your destination, dates and interests. Choose with me lets you pick verified places for a day, then schedule them. Review the proposed stops, times and walking in Plan, then confirm to save. For a saved trip, ask to change a stop or time; review the proposed changes before confirming. Start Journey becomes available after the day has saved stops.' }])
      setDraft(''); return
    }
    if (!tripId && tripBrief && /\b(?:what (?:do (?:you|u) mean|does (?:that|this) mean)|i (?:already )?told (?:you|u))\b/i.test(message)) {
      const knownDates = tripBrief.start_date && tripBrief.end_date
        ? `I have your trip dates: ${tripBrief.start_date} to ${tripBrief.end_date}.`
        : 'I still need your arrival and departure dates.'
      const explanation = walkingChoicePending && verifiedPreview
        ? 'The walking question is optional: less walking allows up to 2.5 km a day, balanced 4 km, and more walking 6 km. You can say skip to use balanced.'
        : requiredBriefQuestions[0] ?? 'Your trip details are retained. You can update them here or review your itinerary in Plan.'
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: `${knownDates} ${explanation}` }])
      setDraft(''); return
    }
    if (!tripId && tripBrief && /^(?:what (?:is|are)|what's|why is|tell me about)\s+.{2,80}\b(?:known|famous)\s+for[?.!]*$/i.test(message)) { chat.mutate(message); return }
    if (tripId && currentDay && finishedChoosingPlaces(message)) { closePlaceChoices(message); return }
    if (tripId && currentDay && asksNextStep(message)) {
      placeSearchId.current += 1; discoverSavedPlaces.reset(); setSavedSuggestions([]); setSavedSuggestionPage(0); setDraft('')
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: journeyActive
        ? 'Continue at the current stop in Plan. Confirm arrival when you get there, ask for its guide, or move to the next stop after visiting.'
        : `Review Day ${currentDay.day_number}'s stops, times, and walking route in Plan. When you are ready, choose Start Journey for this trip.` }])
      return
    }
    const originMention = /(?:i(?:'m| am) staying at|my hotel is|start(?:ing)? (?:from|at))\s+(.+)/i.exec(message)
    if (originMention?.[1] && !tripId && !verifiedPreview) setOriginRequest(originMention[1].trim())
    if (originMention?.[1] && (tripId || verifiedPreview)) { setOriginRequest(originMention[1].trim()); setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: 'I found your starting-place request. Choose the verified hotel or address below before I use it in your day routes.' }]); setDraft(''); return }
    if (!message || chat.isPending || extractBrief.isPending || reviseInGuide.isPending || replaceInGuide.isPending || replanDayInGuide.isPending || replanTripInGuide.isPending) return
    const questionStopId = placeGuideTarget(message, selectedTrip?.destination_name, currentDay?.items ?? [], guideStopId)
    if (questionStopId) { if (!message || journeyBusy) return; void journeyGuide.current?.ask(message, questionStopId).then(() => setDraft('')).catch(() => undefined); return }
    if (!tripId && tripBrief && walkingChoicePending && !requiredBriefQuestions.length && /^(?:skip|no preference|whatever you think|surprise me)[.!?]?$/i.test(message)) { setTripBrief({ ...tripBrief, max_walking_km: 4, pace: tripBrief.pace ?? 'balanced' }); setWalkingChoicePending(false); setBriefTurns(previous => [...previous, { question: 'How much would you like to walk?', answer: message }]); setDraft(''); return }
    if (!tripId && tripBrief && (walkingChoicePending || /^(?:less walking|balanced|more walking)(?: please)?[.!?]?$/i.test(message) || /\bwalk(?:ing)?\b.*\b\d+(?:\.\d+)?\s*(?:km|kilometers?)\b|\b\d+(?:\.\d+)?\s*(?:km|kilometers?)\b.*\bwalk(?:ing)?\b/i.test(message))) { extractBrief.mutate(message); return }
    const tripStopTarget = !tripId && tripBrief && verifiedPreview && dayPlans.length ? tripWideStopTarget(message) : null
    if (tripStopTarget && verifiedPreview && fixedStops) {
      replanTripInGuide.mutate({ request: message, trip: verifiedPreview, current: dayPlans, target: tripStopTarget, fixed: fixedStops })
      return
    }
    if (!tripId && composerMode === 'revision' && isTripWideCorrection(message)) {
      setComposerMode('planning')
      extractBrief.mutate(message)
      return
    }
    if (!tripId && composerMode === 'revision' && (!revisionTarget || !verifiedPreview)) {
      setComposerMode('planning')
      extractBrief.mutate(message)
      return
    }
    if (!tripId && composerMode === 'revision' && message.length < 3) return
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

  const focusedStart = !tripId && !tripBrief && !verifiedPreview && view === 'guide'
  const hasConversation = messages.length > 0 || briefTurns.length > 0
  const planningChoices = <><div className="flex flex-wrap gap-2" role="group" aria-label={t('planningStyle')}><Button type="button" variant={planningStyle === 'automatic' ? 'secondary' : 'outline'} aria-pressed={planningStyle === 'automatic'} onClick={() => { automaticAttempt.current = ''; setPlanningStyle('automatic') }}>{t('planForMe')}</Button><Button type="button" variant={planningStyle === 'guided' ? 'secondary' : 'outline'} aria-pressed={planningStyle === 'guided'} onClick={() => setPlanningStyle('guided')}>{t('chooseWithMe')}</Button></div><p className="mt-1 text-xs text-slate-500">{planningStyle === 'automatic' ? t('automaticHint') : t('guidedHint')}</p></>
  function selectTripDestination(destination: string) {
    if (tripBrief && isCountryName(tripBrief.destination)) {
      const countryQuestion = t('countryNeedsCity').replace('{country}', tripBrief.destination ?? '')
      setBriefTurns(previous => previous.map(turn => turn.question === countryQuestion ? { ...turn, question: t('askDates') } : turn))
    }
    setTripBrief(previous => previous ? { ...previous, destination } : previous)
  }
  function startOver(confirmed = false) {
    if (!confirmed && !window.confirm(t('startOverConfirm'))) return
    clearDiscovery()
    setMessages([])
    setBriefTurns([])
    setTripBrief(null)
    setBriefQuestions([])
    setDraft('')
    setComposerMode('planning')
    setPlanningStyle('automatic')
    setAutoPreferencesAnswered(false)
    setWalkingChoicePending(false)
    setOriginRequest('')
    setSavedNotice('')
    extractBrief.reset()
    automaticPlan.reset()
    reviseInGuide.reset()
    replaceInGuide.reset()
    replanDayInGuide.reset()
    replanTripInGuide.reset()
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      next.delete('trip'); next.delete('day'); next.delete('journey'); next.set('view', 'guide')
      return next
    }, { replace: true })
    setView('guide')
  }

  return <div className="mx-auto flex h-full min-h-0 min-w-0 max-w-[1560px] flex-col gap-2">
    <header className="sr-only"><div className="min-w-0"><h1 className="truncate text-lg font-bold tracking-tight text-slate-950 sm:text-xl">{selectedTrip?.title ?? verifiedPreview?.destination.name ?? 'Plan your next trip'}</h1><p className="text-xs text-slate-500">{text("Your guide, itinerary, and route in one place")}</p></div><span className="shrink-0 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">{tripId ? 'Saved trip' : 'Planning'}</span></header>
    {!tripId && <p role="status" className="sr-only">{text("Next:")} {!tripBrief ? 'describe your trip' : requiredBriefQuestions.length ? 'answer the next question' : !verifiedPreview ? 'checking your destination and dates' : planningStyle === 'automatic' && automaticPlan.isPending ? 'AI is drafting your trip' : !includedPlaces.length ? planningStyle === 'automatic' ? automaticPlan.isError ? 'retry the draft or adjust your preferences' : 'preparing your itinerary' : 'choose places in Guide' : !dayPlans.length ? 'build your day plan' : 'review your itinerary and prepare exact confirmation in Guide'}.</p>}
    <ProposalRecovery key={session.user.id} session={session} onBlocked={setRecoveryBlocked} onSaved={() => void Promise.all([queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id] })])} />
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
    <div className="order-2 flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto" aria-label={text('Planning context')}>
      <label className="block min-w-0 flex-1 text-xs font-semibold text-slate-600 sm:w-64 sm:flex-none"><span className="sr-only">{text("Trip")}</span>
        <select aria-label={text('Trip context')} className="workspace-picker h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal" value={tripId} disabled={chat.isPending || generate.isPending || apply.isPending || extractBrief.isPending} onChange={event => setSearchParams(event.target.value ? { trip: event.target.value, view } : { view: 'guide' })}>
          <option value="">{t('newTripContext')}</option>
          {trips.data?.map(trip => <option key={trip.id} value={trip.id}>{trip.title} · {trip.destination_name}</option>)}
        </select>
      </label>
      {tripId && view !== 'plan' ? <label className="block min-w-0 flex-1 text-xs font-semibold text-slate-600 sm:w-44 sm:flex-none"><span className="sr-only">{text('Day')}</span>
        <select aria-label={text('Trip day')} className="workspace-picker h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal" value={dayId} onChange={event => setSearchParams(previous => { const next = new URLSearchParams(previous); if (event.target.value) next.set('day', event.target.value); else next.delete('day'); next.delete('journey'); return next })} disabled={generate.isPending || apply.isPending}>
          <option value="">{text("Choose a day")}</option>
          {itinerary.data?.days.map(day => <option key={day.id} value={day.id}>{t('day')} {day.day_number} · {displayDate(day.date)}</option>)}
        </select>
      </label> : <div className="sr-only">{verifiedPreview ? `${verifiedPreview.destination.name} · ${tripBrief?.selected_day ?? 'Choose a day in Plan'} · unsaved preview` : 'Describe a new trip in Guide, then review it in Plan.'}</div>}
      {trips.isPending && <p role="status" className="text-sm text-slate-600">{text("Loading your trips…")}</p>}
      {trips.isError && <p role="alert" className="text-sm text-red-700">{text("Trips could not load. General questions still work.")}</p>}
    </div>
    <div className="order-1 flex shrink-0 gap-1" role="group" aria-label={text('Planning views')}>{(['guide', 'plan', 'map'] as const).map(value => <Button key={value} type="button" variant={view === value ? 'secondary' : 'outline'} aria-pressed={view === value} onClick={() => setView(value)} className="min-h-11 min-w-16 rounded-lg border-0 px-3 shadow-none aria-pressed:bg-primary aria-pressed:text-white">{t(value)}</Button>)}</div>
    </div>
    {tripId && currentDay && view === 'guide' && <div className="shrink-0 rounded-lg border border-teal-100 bg-teal-50 px-3 py-2 text-sm text-teal-950" aria-label={text('Guide context')}>
      <span className="font-semibold">{selectedTrip?.title} · {text('Day')} {currentDay.day_number}</span>
      {guideStopId && currentDay.items.find(stop => stop.id === guideStopId) && <span> · {text('Discussing')} {currentDay.items.find(stop => stop.id === guideStopId)?.title}</span>}
      {pendingTask && <span className="ml-2 rounded-full bg-white px-2 py-1 font-semibold">{text('Pending change')} · {pendingTask.dayIds.length ? pendingTask.dayIds.map(id => itinerary.data?.days.find(day => day.id === id)?.day_number).filter(Boolean).map(number => `${text('Day')} ${number}`).join(', ') : `${text('Day')} ${currentDay.day_number}`} · {text(pendingTask.phase === 'review' ? 'Ready for review' : pendingTask.phase === 'clarifying' ? 'Needs your answer' : pendingTask.phase === 'failed' ? 'Needs retry' : 'Preparing')}</span>}
      {!pendingTask && (savedRevisionRequest || savedPlan || proposal || dayChange) && <span className="ml-2 rounded-full bg-white px-2 py-1 font-semibold">{text('Pending change')} · {text('Review before saving')}</span>}
    </div>}
    <div className={`grid w-full min-h-0 min-w-0 flex-1 gap-3 ${focusedStart ? '' : view === 'guide' ? 'lg:grid-cols-[minmax(0,1.8fr)_minmax(19rem,1fr)]' : 'lg:grid-cols-[minmax(0,1.4fr)_minmax(19rem,1fr)]'}`}>
      <section className={`${view === 'guide' ? 'flex' : 'hidden lg:flex'} h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white`} aria-label={text("AI Guide conversation")}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2"><div><h2 className="font-bold text-slate-950">{t('yourAiGuide')}</h2><p className={tripId ? "text-sm text-slate-600" : "sr-only"}>{tripId && currentDay ? `${selectedTrip?.destination_name ?? t('yourTripPlan')} · ${t('day')} ${currentDay.day_number} · ${text(journeyActive ? 'On your journey' : 'Editing itinerary')}` : t('guideSubtitle')}</p></div><div className="flex shrink-0 items-center gap-2">{!tripId && (messages.length > 0 || briefTurns.length > 0 || tripBrief || verifiedPreview) && <Button type="button" variant="outline" size="sm" onClick={() => startOver()} disabled={extractBrief.isPending || automaticPlan.isPending}>{t('startOver')}</Button>}</div></div>
        {!tripId && tripBrief && <div className="guide-destination-summary z-10 shrink-0 border-b border-slate-100 bg-white px-3 py-2">
          <TripDestinationPreview automatic key={`${tripBrief.start_date}|${tripBrief.end_date}`} session={session} name={tripBrief.destination} start={tripBrief.start_date} end={tripBrief.end_date} onDestinationSelected={selectTripDestination} onVerified={value => { clearDiscovery(); setVerifiedPreview(value); setComposerMode(value && !requiredBriefQuestions.length ? 'question' : 'planning') }} />
          {verifiedPreview && <details className="mt-2 rounded-xl border border-teal-100 bg-white p-3" ref={originDetailsRef} open={Boolean(originRequest) && !verifiedPreview.origin}>
            <summary className="cursor-pointer text-sm font-semibold text-teal-900">{verifiedPreview.origin ? `${text('Starting at')} ${verifiedPreview.origin.name}` : t('addHotel')}</summary>
            <div className="mt-2"><NewTripOriginPicker key={`${verifiedPreview.destination.id}:${originRequest}`} session={session} trip={verifiedPreview} requestedPlace={originRequest} busy={automaticPlan.isPending || originReview.isPending} onChange={changeDraftOrigin} onConfirmed={() => { const details = originDetailsRef.current; if (details) { details.open = false; details.querySelector('summary')?.focus() } }} /></div>
          </details>}
        </div>}
        <div ref={conversationScroll} aria-label={text("Chat messages")} className="min-h-0 flex-1 space-y-4 overscroll-contain overflow-y-auto bg-gradient-to-b from-white to-sky-50/40 p-4 sm:p-5" aria-live="polite">
          {tripId && <details className="rounded-xl border border-teal-100 bg-white p-3" open={Boolean(originRequest)}><summary className="cursor-pointer text-sm font-semibold text-teal-900">{text('Starting place or hotel')}</summary><div className="mt-3"><TripOriginPicker session={session} tripId={tripId} tripRevision={itinerary.data?.trip.revision ?? selectedTrip?.revision ?? 0} requestedPlace={originRequest} /></div></details>}
          {!journeyActive && messages.length === 0 && briefTurns.length === 0 && <div className="rounded-xl bg-sky-50 p-5 text-slate-700"><h2 className="font-bold text-slate-950">{tripId ? `Plan your ${selectedTrip?.destination_name ?? 'trip'} day together` : 'What would you like to explore?'}</h2><p className="mt-2 text-sm">{tripId ? `Ask me to add a food stop, find a museum, or change the order of Day ${currentDay?.day_number ?? 1}. Nearby place choices appear here; Plan holds the detailed schedule.` : 'Describe your destination, dates, and interests to start a trip. You can also switch to general questions. This conversation stays in this tab.'}</p></div>}
          {aiPlaces.length > 0 && verifiedPreview && !tripId && planningStyle === 'guided' && <div className="rounded-xl border border-teal-200 bg-teal-50 p-3"><h2 className="font-semibold text-slate-950">{text("Verified places near")} {verifiedPreview.destination.name}</h2><div className="mt-2 flex snap-x gap-2 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible xl:grid-cols-3">{availableAiPlaces.slice(aiPlaceOffset, aiPlaceOffset + 3).map(place => <article key={place.id} className="min-w-[min(80vw,16rem)] snap-start rounded-lg bg-white p-2 text-sm sm:min-w-0"><PlacePhoto session={session} placeId={place.id} name={place.name} className="mb-2 h-20 rounded-lg" /><p className="font-semibold">{place.name}</p><p className="line-clamp-2 text-xs text-slate-600">{place.address ?? 'Address unavailable'}</p><p className="mt-1 text-xs text-teal-900">{placeSuggestionReason(place.category, tripBrief?.interests ?? [], verifiedPreview.destination.name)}</p><p className="text-xs text-slate-500">{place.attribution}</p><div className="mt-2 flex flex-wrap gap-1"><Button type="button" size="sm" variant={includedPlaces.some(item => item.id === place.id) ? 'secondary' : 'default'} disabled={includedPlaces.some(item => item.id === place.id)} onClick={() => { setNewDayPreview(null); setAiPlaceOffset(0); setIncludedPlaces(previous => [...previous, place]) }}>{includedPlaces.some(item => item.id === place.id) ? 'Included' : 'Include in preview'}</Button><Button type="button" size="sm" variant="outline" onClick={() => focusNewTripPlace(place.id)}>{text("View on map")}</Button></div></article>)}</div>{availableAiPlaces.length > 3 && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setAiPlaceOffset(current => current + 3 >= availableAiPlaces.length ? 0 : current + 3)}>{text("Show another")}</Button>}</div>}
        {!tripId && <div className="space-y-3" aria-label={text("Trip brief conversation")}>{planningHistory.map(entry => entry.kind === 'brief'
            ? <div key={`brief-${entry.sequence}`} className="space-y-3">{!['Trip description', 'Brief update'].includes(entry.turn.question) && <p className="mr-auto max-w-[90%] rounded-2xl bg-slate-50 p-3 text-sm text-slate-800">{translatePlanningQuestion(entry.turn.question, t)}</p>}<p className="ml-auto max-w-[85%] rounded-2xl bg-sky-100 p-3 text-sm text-slate-900">{entry.turn.answer}</p></div>
            : <div key={`message-${entry.sequence}`}>{renderMessage(entry.message, entry.sequence)}</div>)}{requiredBriefQuestions.length > 0 && !countryDestinationPending && <p className="mr-auto max-w-[90%] rounded-2xl bg-slate-50 p-3 text-sm text-slate-800" role="status">{translatePlanningQuestion(requiredBriefQuestions[0], t)}</p>}{extractBrief.isPending && <p role="status" className="text-sm text-slate-600">{text("Thinking about your trip...")}</p>}{extractBrief.isError && <p role="alert" className="text-sm text-red-700">{extractBrief.error.message} {text("Your message is ready to retry.")}</p>}</div>}
          {tripId && journeyActive && journeyStartedAt !== null && journeyStartedAt > 0
            ? <details className="rounded-xl border border-slate-200 bg-white p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-900">Planning history · {journeyStartedAt} {text("messages")}</summary><div className="mt-3 space-y-3">{messages.slice(0, journeyStartedAt).map(renderMessage)}</div></details>
            : tripId ? messages.slice(0, journeyStartedAt ?? messages.length).map(renderMessage) : null}
          {tripId && currentDay && <JourneyGuide key={tripId + currentDay.id} ref={journeyGuide} onContextChange={setGuideStopId} hideControls onConversationChange={scrollConversationToEnd} session={session} tripId={tripId} dayId={currentDay.id} tripRevision={itinerary.data!.trip.revision} stops={currentDay.items} routeSummary={walking.data?.route ? { distanceMeters: walking.data.route.distanceMeters, durationSeconds: walking.data.route.durationSeconds } : null} nextDay={itinerary.data?.days.find(day => day.day_number === currentDay.day_number + 1) ?? null} onNextDay={id => setSearchParams({ trip: tripId, day: id, view: 'plan' })} startOnOpen={searchParams.get('journey') === 'start'} onActive={handleJourneyActive} onBusy={setJourneyBusy} onCurrentStopChange={keepDirectionsForCurrentStop} onShowMap={id => { setSelectedMapId(id); setDirectionsTargetId(id); setView('map') }} />}
          {journeyStartedAt !== null && messages.slice(journeyStartedAt).map((item, index) => renderMessage(item, journeyStartedAt + index))}
          {pendingTask?.id === prepareSavedDay.variables?.id && prepareSavedDay.isPending && <p role="status">{text("Finding verified places and checking your day’s visit and walking times…")}</p>}
          {pendingTask?.id === prepareSavedDay.variables?.id && pendingTask?.phase === 'failed' && <div role="alert" className="rounded-xl bg-amber-50 p-3 text-sm"><p>{text("Your trip has not changed.")}</p><div className="mt-2 flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => { if (pendingTask) continueSavedPlan(pendingTask) }}>{text("Try again")}</Button><Button type="button" variant="ghost" onClick={() => setView('plan')}>{text("Open trip in Plan")}</Button></div></div>}
          {savedPlan && <section aria-label={text("Saved day proposal")} className="space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
            <h3 className="font-bold">{text("Review proposed additions")}</h3>
            {savedPlan.days.map(day => <div key={day.day_id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold">{day.day_date} · {day.items.length} verified additions · {day.retained_stop_count} {text("existing stops kept")}</p>{day.availability_notice && <p className="mt-2 text-amber-900">{day.availability_notice}</p>}<ol className="mt-2 space-y-1">{day.full_schedule.map(item => <li key={item.place_id}>{item.start_time} · {item.name} · {item.duration_minutes} {text("min")} {item.item_id ? '(existing)' : `(${item.role})`}</li>)}</ol><p className="mt-2 text-xs">{day.schedule_review.note}</p></div>)}
            <p className="text-xs">{text("Times are suggestions; opening hours and bookings are unverified. This proposal is not saved yet.")}</p>
            {savePreparedPlan.isError && <p role="alert" className="text-sm text-red-700">{savePreparedPlan.error.message} {text("The save result is uncertain. Check its status before retrying.")}</p>}
            {savePreparedPlan.isError && <Button type="button" variant="outline" disabled={checkSavedPlan.isPending} onClick={() => checkSavedPlan.mutate(savedPlan.id)}>{text("Check save status")}</Button>}
            {checkSavedPlan.isError && <p role="alert">{text("Could not check the result. Try the status check again.")}</p>}
            {Date.parse(savedPlan.expires_at) <= clockNow && <p role="status">{text("This proposal expired. Discard it and prepare a new review.")}</p>}
            <div className="flex flex-wrap gap-2"><Button type="button" disabled={savePreparedPlan.isPending || savePreparedPlan.isError || checkSavedPlan.isPending || !Number.isFinite(Date.parse(savedPlan.expires_at)) || Date.parse(savedPlan.expires_at) <= clockNow} onClick={confirmSavedPlan}>{savePreparedPlan.isPending ? 'Saving…' : 'Confirm and save these stops'}</Button><Button type="button" variant="outline" disabled={savePreparedPlan.isPending || savePreparedPlan.isError || checkSavedPlan.isPending} onClick={() => { forgetProposal(session.user.id, 'saved-plan'); updatePendingTask(null); setSavedPlan(null); setMessages(previous => [...previous, { role: 'assistant', content: 'I discarded the proposal. Your saved trip is unchanged.' }]) }}>{text("Discard proposal")}</Button></div>
          </section>}
          {dayChange && tripId && <TripDayReview key={`${tripId}:${dayChange.key}`} session={session} tripId={tripId} initialDate={dayChange.date} onBusy={setDaySaving} onCancel={() => { setDayChange(null); setMessages(previous => [...previous, { role: 'assistant', content: 'I cancelled the day change. Your trip is unchanged.' }]) }} onSaved={id => { setDayChange(null); setMessages(previous => [...previous, { role: 'assistant', content: 'The new day is saved and empty. Choose places to plan it, or add stops manually in Plan.' }]); void Promise.all([queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] })]); setSearchParams({ trip: tripId, day: id, view: 'plan' }) }} />}
          {generate.isPending && <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm">{text("Preparing a day plan from your saved places…")}</p>}
          {generate.isError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{generate.error.message} {text("Your trip is unchanged.")}</p>}
          {savedRevisionRequest && tripId && currentDay && <SavedDayRevision key={`${tripId}:${currentDay.id}:${savedRevisionRequest.id}`} session={session} tripId={tripId} dayId={savedRevisionRequest.dayId ?? currentDay.id} fixedStops={(itinerary.data?.days.find(day => day.id === (savedRevisionRequest.dayId ?? currentDay.id))?.items ?? []).filter(item => item.is_fixed).map(item => item.title)} chatRequest={savedRevisionRequest.text} journeyOnly={savedRevisionRequest.journeyOnly} onApplied={() => { setSavedRevisionRequest(null); setMessages(previous => [...previous, { role: 'assistant', content: savedRevisionRequest.journeyOnly ? 'The reviewed change was saved. Resume your journey to continue from the next stop.' : 'The reviewed day change was saved. Check the updated times and route in Plan.' }]); void Promise.all([queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }), queryClient.invalidateQueries({ queryKey: ['journey', session.user.id, tripId] })]) }} />}
          {savedSuggestions.length > 0 && <section className="rounded-xl border border-teal-200 bg-teal-50 p-3" aria-label={text("Nearby place choices")}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-950">{text("Choose a verified place for this day")}</h3><Button type="button" size="sm" variant="outline" disabled={addSavedPlace.isPending} onClick={() => closePlaceChoices()}>{text("Done choosing")}</Button></div><p className="mt-1 text-xs text-slate-600">{text("Place details come from Geoapify. Photos, menus, and opening hours are not verified here.")}</p><div className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible xl:grid-cols-3">{savedSuggestions.slice(savedSuggestionPage * 3, savedSuggestionPage * 3 + 3).map(place => <article key={place.id} className="min-w-[min(76vw,15rem)] snap-start rounded-xl border border-teal-100 bg-white p-2 sm:min-w-0"><PlacePhoto session={session} placeId={place.id} name={place.name} className="mb-2 h-20 rounded-lg" /><p className="line-clamp-2 text-sm font-semibold text-slate-900">{place.name}</p><p className="line-clamp-2 text-xs text-slate-600">{place.address ?? 'Address unavailable'}</p><p className="mt-1 text-[11px] text-slate-500">{place.attribution}</p><Button type="button" size="sm" className="mt-2 w-full" disabled={addSavedPlace.isPending} onClick={() => addSavedPlace.mutate(place)}>{addSavedPlace.isPending && addSavedPlace.variables?.id === place.id ? 'Adding…' : 'Add to this day'}</Button></article>)}</div>{savedSuggestions.length > 3 && <div className="mt-2 flex items-center justify-between gap-2 text-xs"><Button type="button" variant="outline" size="sm" disabled={savedSuggestionPage === 0} onClick={() => setSavedSuggestionPage(page => page - 1)}>{text("Previous choices")}</Button><span>{savedSuggestionPage * 3 + 1}–{Math.min(savedSuggestionPage * 3 + 3, savedSuggestions.length)} {text("of")} {savedSuggestions.length}</span><Button type="button" variant="outline" size="sm" disabled={(savedSuggestionPage + 1) * 3 >= savedSuggestions.length} onClick={() => setSavedSuggestionPage(page => page + 1)}>{text("More choices")}</Button></div>}{addSavedPlace.isError && <p role="alert" className="mt-2 text-sm text-red-700">{addSavedPlace.error.message} {text("Nothing was added. Try again after refreshing the trip.")}</p>}</section>}
          {discoverSavedPlaces.isPending && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{text("Finding nearby verified places for this day…")}</p>}
          {discoverSavedPlaces.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{discoverSavedPlaces.error.message} {text("Your trip is unchanged. The request is ready to retry.")}</p>}
          {!tripId && tripBrief && <>
            {verifiedPreview && walkingChoicePending && !requiredBriefQuestions.length && <div role="status" className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-sm text-teal-950">{text("How much would you like to walk?")}<div className="mt-2 flex flex-wrap gap-2">{([{ label: 'Less walking (2.5 km)', km: 2.5, pace: 'relaxed' }, { label: 'Balanced (4 km)', km: 4, pace: 'balanced' }, { label: 'More walking (6 km)', km: 6, pace: 'packed' }] as const).map(choice => <Button key={choice.km} type="button" onClick={() => { if (!tripBrief) return; setBriefTurns(previous => [...previous, { question: 'How much would you like to walk?', answer: choice.label }]); setTripBrief({ ...tripBrief, max_walking_km: choice.km, pace: choice.pace }); setWalkingChoicePending(false) }}>{choice.label}</Button>)}</div></div>}
            {verifiedPreview && planningStyle === 'guided' && <div className="space-y-2 rounded-xl border border-teal-100 bg-teal-50 p-3 text-sm"><p>{tripBrief.selected_day ? `Choosing places for Day ${verifiedPreview.days.find(day => day.date === tripBrief.selected_day)?.day_number ?? 1}. Selected places are not scheduled or saved yet. Open Plan to suggest a schedule for this day.` : 'Choose a day to plan. Pick places below, then open Plan to suggest their order and times. You can plan the other days afterward.'}</p><div role="group" aria-label={text("Choose a planning day")} className="flex flex-wrap gap-2">{verifiedPreview.days.map(day => <Button key={day.date} type="button" size="sm" variant={tripBrief.selected_day === day.date ? 'secondary' : 'outline'} aria-pressed={tripBrief.selected_day === day.date} onClick={() => updateBrief({ ...tripBrief, selected_day: day.date })}>{text("Day")} {day.day_number} · {displayDate(day.date)}</Button>)}</div><Button type="button" size="sm" variant="outline" onClick={() => setView('plan')}>{text("Schedule selected places in Plan")}</Button></div>}
            {verifiedPreview && planningStyle === 'automatic' && <FixedCommitmentResolver brief={tripBrief} places={includedPlaces} choices={fixedChoices} session={session} trip={verifiedPreview} onInclude={place => setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place])} onChange={choices => { setFixedChoices(choices); setNewDayPreview(null); changeDayPlans([]) }} />}
            {verifiedPreview && planningStyle === 'guided' && <TripPlaceDiscovery key={verifiedPreview.destination.id} session={session} preview={verifiedPreview} included={includedPlaces} onInclude={place => { setNewDayPreview(null); setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place]) }} onView={place => focusNewTripPlace(place.id)} onOptions={setDiscoveryOptions} />}
            {verifiedPreview && dayPlans.length > 0 && !fixedPlansReady && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{text("Resolve and schedule every fixed plan at its reported place and time before final review.")}</p>}
            {verifiedPreview && planningStyle === 'guided' && dayPlans.length > 0 && guidedUnplannedPlaces.length > 0 && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{guidedUnplannedPlaces.length} {text("selected places still need a day plan. Choose another day in Plan and schedule them before the final review.")}</p>}
            {verifiedPreview && dayPlans.length > 0 && fixedPlansReady && (planningStyle !== 'guided' || guidedUnplannedPlaces.length === 0) && !originReview.isPending && !originReview.isError && !validateEditableTripPlans(dayPlans, verifiedPreview) && <NewTripConfirmation key={`${verifiedPreview.destination.id}:${JSON.stringify(verifiedPreview.origin)}:${JSON.stringify(dayPlans.map(plan => ({ date: plan.day_date, items: plan.items.map(item => [item.place_id, item.start_time, item.duration_minutes, item.is_fixed]) })))}`} session={session} trip={verifiedPreview} dayPlans={dayPlans} onEdit={() => setView('plan')} autoPrepare={planningStyle === 'automatic'} onSaved={() => void queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] })} />}
          </>}
          {chat.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{text("AI Guide is thinking…")}</p>}
          {originReview.isPending && <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm">{text("Checking walking from your starting place. Your stops and visit times stay the same.")}</p>}
          {originReview.isError && <div role="alert" className="rounded-xl bg-amber-50 p-3 text-sm">{originReview.error.message}<Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => { if (verifiedPreview) originReview.mutate({ trip: verifiedPreview, plans: dayPlans }) }}>{text("Check routes again")}</Button></div>}
          {automaticPlan.isPending && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{text("Finding verified places and drafting each day…")}</p>}
          {automaticPlan.isError && planningStyle === 'automatic' && !totalStopCountUnresolved && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{automaticPlan.error.message} {text("Your trip details remain available.")} <Button type="button" variant="outline" size="sm" className="ml-2" onClick={() => { automaticAttempt.current = ''; automaticPlan.reset(); if (verifiedPreview && tripBrief && fixedStops) automaticPlan.mutate({ trip: verifiedPreview, interests: tripBrief.interests, pace: tripBrief.pace, fixed: fixedStops, target: tripBrief.stops_per_day ?? undefined, walking: tripBrief.max_walking_km ?? null }) }}>{text("Try again")}</Button></div>}
          {replanTripInGuide.isPending && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{text("Finding more verified places for every day…")}</p>}
          {replanTripInGuide.isError && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{text("I couldn’t draft that many verified stops for every day. Your current plan is unchanged. Try again or ask for fewer places.")}</p>}
          {!tripId && planningStyle === 'automatic' && Boolean(tripBrief?.commitments.length) && fixedStops === null && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{text("Confirm each fixed plan's date, local time, verified place, and visit duration so I can plan around it.")}</p>}
          {chat.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{chat.error.message} {text("Your question is still in the box so you can try again.")}</p>}
          {reviseInGuide.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{text("Reviewing the requested day change…")}</p>}
          {reviseInGuide.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{reviseInGuide.error.message} {text("Your current preview is unchanged; your request is ready to retry.")}</p>}
          {replaceInGuide.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{text("Finding a verified replacement and checking the updated day…")}</p>}
          {replaceInGuide.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{replaceInGuide.error.message} {text("Your current preview is unchanged; your request is ready to retry.")}</p>}
          {replanDayInGuide.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{text("Finding verified places and rebuilding that day…")}</p>}
          {replanDayInGuide.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{replanDayInGuide.error.message} {text("Your current preview is unchanged; your request is ready to retry.")}</p>}
        </div>
        <div className="guide-composer shrink-0 space-y-2 border-t border-slate-100 bg-white p-2 sm:p-3">
        {!tripId && (hasConversation ? <details className="text-xs text-slate-600"><summary className="cursor-pointer py-1">{t('planningStyle')}: {planningStyle === 'automatic' ? t('planForMe') : t('chooseWithMe')}</summary><div className="pt-2">{planningChoices}</div></details> : planningChoices)}
        {!tripId && <details className="text-xs text-slate-600"><summary className="cursor-pointer py-1">{text("Conversation options")}</summary><div className="flex flex-wrap gap-2" role="group" aria-label={text("Conversation mode")}>
          <Button type="button" variant={composerMode === 'planning' ? 'secondary' : 'outline'} aria-pressed={composerMode === 'planning'} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onClick={() => setComposerMode('planning')}>{tripBrief ? 'Update trip details' : 'Plan a trip'}</Button>
          <Button type="button" variant={composerMode === 'question' ? 'secondary' : 'outline'} aria-pressed={composerMode === 'question'} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onClick={() => setComposerMode('question')}>{verifiedPreview ? 'Find places or ask' : 'Ask a general question'}</Button>
          {revisionTarget && <Button type="button" variant={composerMode === 'revision' ? 'secondary' : 'outline'} aria-pressed={composerMode === 'revision'} disabled={journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onClick={() => setComposerMode('revision')}>{text("Revise day plan")}</Button>}
        </div></details>}
        <form onSubmit={send} className="flex min-w-0 items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"><label className="sr-only" htmlFor="ai-guide-message">{text("Ask AI Guide")}</label><textarea id="ai-guide-message" aria-describedby="ai-guide-composer-hint" className="h-12 min-h-12 w-0 min-w-0 flex-1 resize-none rounded-md border-0 bg-white p-3 text-base sm:resize-y sm:text-sm" placeholder={countryDestinationPending ? t('countryCityPlaceholder').replace('{country}', tripBrief?.destination ?? '') : composerMode === 'revision' ? t('revisionPlaceholder') : t('askGuide')} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return; event.preventDefault(); const submit = event.currentTarget.form?.querySelector<HTMLButtonElement>('button[type="submit"]'); if (!submit?.disabled) send() }} maxLength={composerMode === 'revision' ? 1000 : 2000} disabled={recoveryBlocked || journeyBusy || addSavedPlace.isPending || chat.isPending || extractBrief.isPending || reviseInGuide.isPending || replaceInGuide.isPending || replanDayInGuide.isPending || replanTripInGuide.isPending} required /><VoiceInputButton language={language} disabled={recoveryBlocked || journeyBusy || chat.isPending || extractBrief.isPending || reviseInGuide.isPending} onTranscript={transcript => setDraft(previous => `${previous.trimEnd()}${previous.trim() ? ' ' : ''}${transcript}`.slice(0, composerMode === 'revision' ? 1000 : 2000))} /><Button type="submit" className="shrink-0 bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={recoveryBlocked || journeyBusy || addSavedPlace.isPending || chat.isPending || extractBrief.isPending || reviseInGuide.isPending || replaceInGuide.isPending || replanDayInGuide.isPending || replanTripInGuide.isPending || (!tripId && !journeyActive && composerMode === 'revision' && revisionTarget !== null && draft.trim().length < 3) || !draft.trim()}>{t('send')}</Button></form><p id="ai-guide-composer-hint" className="text-[11px] text-slate-500">{t('composerHint')}</p>
        </div>
      </section>
      <div className={`${focusedStart ? 'hidden' : view === 'guide' ? 'hidden lg:block' : 'block'} min-h-0 min-w-0 space-y-3 overflow-y-auto`}>
        <section className={`${view === 'map' ? 'hidden' : view === 'plan' ? 'block' : 'hidden lg:block'} rounded-2xl border border-slate-200 bg-white p-3 sm:p-5`} aria-label={text("Current day and proposed plan")}>
          {(!tripId || view !== 'plan') && <><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-950">{currentDay ? `Day ${currentDay.day_number} · ${displayDate(currentDay.date)}` : t('yourTripPlan')}</h2>{selectedTrip && <Button type="button" size="sm" variant="outline" onClick={() => setView('plan')}>{text("Edit in Plan")}</Button>}</div>
          {selectedTrip ? <p className="mt-1 text-sm text-slate-600">{selectedTrip.destination_name} · {selectedTrip.start_date}–{selectedTrip.end_date}</p> : <p className="mt-2 text-sm text-slate-600">{tripBrief ? 'Draft itinerary: review and edit before saving.' : 'Describe a trip with your guide to build an itinerary here.'}</p>}</>}
          {!tripId && tripBrief && <div className="mt-4 space-y-3" aria-label={text("Unsaved trip summary")}>
            <p className="font-semibold text-slate-900">{verifiedPreview?.destination.name ?? tripBrief.destination ?? 'Choose your destination'}</p>
            <p className="text-sm text-slate-600">{tripBrief.start_date ?? 'Arrival date needed'} / {tripBrief.end_date ?? 'Departure date needed'}</p>
            <p className="text-sm text-teal-800">{includedPlaces.length} places chosen / {dayPlans.length} days planned / not saved</p>
            <details className="rounded-xl border border-slate-200 bg-white p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-800">{text("Edit trip details")}</summary><TripBrief value={tripBrief} onChange={updateBrief} onDiscard={() => { clearDiscovery(); setTripBrief(null); setBriefQuestions([]); setBriefTurns([]) }} /></details>
            {verifiedPreview && planningStyle === 'guided' && <FixedCommitmentResolver brief={tripBrief} places={includedPlaces} choices={fixedChoices} session={session} trip={verifiedPreview} onInclude={place => setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place])} onChange={choices => { setFixedChoices(choices); setNewDayPreview(null); changeDayPlans([]) }} />}
            {verifiedPreview && savedPlaces.data?.favorites.some(place => nearPreview(place, verifiedPreview.destination) && !includedPlaces.some(item => item.id === place.external_place_id)) && <div className="mt-4 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">{text("Optional saved places nearby")}</h3><div className="mt-2 flex flex-wrap gap-2">{savedPlaces.data.favorites.filter(place => nearPreview(place, verifiedPreview.destination) && !includedPlaces.some(item => item.id === place.external_place_id)).slice(0, 8).map(place => <Button key={place.external_place_id} type="button" variant="outline" size="sm" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => [...previous, { id: place.external_place_id, name: place.name, latitude: place.latitude, longitude: place.longitude, category: place.category ?? '', address: place.address, provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' }]) }}>{text("Include")} {place.name}</Button>)}</div></div>}
            {includedPlaces.length > 0 && <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-800">{text("Manage selected places")}</summary><ul className="mt-2 space-y-2">{includedPlaces.map(place => <li key={place.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 text-sm ${selectedMapId === place.id ? 'bg-sky-50 ring-1 ring-sky-300' : ''}`}><span>{place.name}</span><span className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" onClick={() => focusNewTripPlace(place.id)}>{text("View on map")}</Button><Button type="button" size="sm" variant="ghost" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => previous.filter(item => item.id !== place.id)); changeDayPlans(dayPlans.map(plan => ({ ...plan, items: plan.items.filter(item => item.place_id !== place.id) })).filter(plan => plan.items.length)) }}>{text("Remove")}</Button></span></li>)}</ul><p className="mt-3 text-xs text-slate-600">{text("These choices are only in this tab. Review the exact plan and confirm in Guide to save your trip.")}</p></details>}
            {verifiedPreview && activeDayDate && activeDaySettings && planningStyle === 'guided' && guidedUnplannedPlaces.length > 0 && <><p className="text-sm text-teal-800">{text("Planning")} {guidedDayPlaces.length} {text("of")} {guidedUnplannedPlaces.length} {text("remaining selected places for this day. The others stay available for your other trip days.")}</p><NewTripDayPreview session={session} trip={verifiedPreview} places={guidedDayPlaces} selectedDate={tripBrief.selected_day} onSelectDate={date => updateBrief({ ...tripBrief, selected_day: date })} fixedStops={(fixedStops ?? []).filter(item => item.day_date === activeDayDate)} blocked={fixedStops === null} value={newDayPreview} onChange={setNewDayPreview} settings={activeDaySettings} onSettingsChange={settings => { setDaySettings(previous => ({ ...previous, [activeDayDate]: settings })); setNewDayPreview(null) }} /></>}
            {newDayPreview && <Button type="button" className="mt-3" onClick={() => { changeDayPlans([...dayPlans.filter(plan => plan.day_date !== newDayPreview.day_date), newDayPreview].sort((a, b) => a.day_date.localeCompare(b.day_date))); setNewDayPreview(null) }}>{text("Add this day to trip preview")}</Button>}
            {verifiedPreview && dayPlans.length > 0 && <><div className="space-y-3" aria-label={text("Draft itinerary")}>{dayPlans.map(plan => <div key={plan.day_date} className="rounded-xl border border-slate-200 bg-white p-3"><h3 className="text-sm font-bold">{plan.day_date}</h3><ol className="mt-2 space-y-2">{plan.items.map(item => <li key={item.place_id} className="flex gap-3 text-sm"><span className="text-teal-700">{item.start_time}</span><span>{item.name}</span></li>)}</ol></div>)}</div><details><summary className="cursor-pointer text-sm font-semibold text-teal-800">{text("Edit itinerary")}</summary><TripItineraryEditor trip={verifiedPreview} plans={dayPlans} onChange={changeDayPlans} /></details></>}
            <Button type="button" variant="outline" onClick={() => setView('guide')}>{text("Continue in Guide")}</Button>
          </div>}
          {tripId && view === 'guide' && <>
            {itinerary.isPending && <p role="status" className="mt-2 text-sm text-slate-600">{text("Loading trip days…")}</p>}{itinerary.isError && <p role="alert" className="mt-2 text-sm text-red-700">{text("Trip days could not load.")} <Button variant="outline" size="sm" onClick={() => void itinerary.refetch()}>{text("Try again")}</Button></p>}
            {currentDay?.items.length ? <ol className="mt-4 space-y-2">{currentDay.items.map((stop, index) => <li key={stop.id} className={`flex gap-3 rounded-xl p-3 ${selectedMapId === stop.id ? 'bg-sky-50 ring-1 ring-sky-300' : 'bg-slate-50'}`}><span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{index + 1}</span><div className="min-w-0 flex-1"><p className="line-clamp-2 break-words font-semibold text-slate-900" title={stop.title}>{stop.title}{stop.is_fixed ? ' · user-reported fixed plan' : ''}</p><p className="text-sm text-slate-600">{stop.start_time?.slice(0, 5) ?? 'Time not set'}{stop.duration_minutes ? ` · ${stop.duration_minutes} min` : ''}</p><div className="mt-2 flex flex-wrap gap-2">{stop.place_latitude !== null && stop.place_longitude !== null && <Button type="button" size="sm" variant="outline" onClick={() => { setSelectedMapId(stop.id); setView('map') }} aria-label={`${text("View on map")}: ${stop.title}`}>{text("View on map")}</Button>}<Button type="button" size="sm" variant="outline" disabled={markFixed.isPending || !stop.start_time || !stop.duration_minutes} onClick={() => { if (stop.is_fixed && !window.confirm(`Remove the fixed-plan label from ${stop.title}? This does not change a booking.`)) return; markFixed.mutate(stop) }}>{stop.is_fixed ? 'Make flexible' : 'Mark as fixed plan'}</Button></div></div></li>)}</ol> : currentDay ? <p className="mt-3 rounded-xl bg-sky-50 p-4 text-sm text-slate-700">{text("No stops on this day yet.")}</p> : itinerary.data?.days.length === 0 ? <p className="mt-3 text-sm text-slate-600">{text("Add a day in My Trips to start planning.")}</p> : null}
            {markFixed.isError && <p role="alert" className="mt-2 text-sm text-red-700">{markFixed.error.message} {text("The fixed-plan label was not changed.")}</p>}
          </>}
          {savedNotice && <p role="status" className="mt-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{savedNotice}</p>}
          {tripId && mountedPlanTripId === tripId && <div className={view === 'plan' || view === 'map' ? '' : 'hidden'}><TripDetailsPage key={tripId} session={session} workspaceTripId={tripId} workspaceDayId={currentDay?.id} workspaceSelectedStopId={selectedMapId} onWorkspaceStopSelect={selectWorkspacePlace} onWorkspaceMapSelect={id => { selectWorkspacePlace(id); setView('map') }} onWorkspaceDirections={id => { selectWorkspacePlace(id); setDirectionsTargetId(id); setView('map') }} onWorkspaceExplain={id => { setView('guide'); void journeyGuide.current?.ask('Give me a 30-second introduction to this place and up to two things to notice.', id).catch(() => undefined) }} onWorkspaceActiveStop={id => { if (!dayPlaceSelections.current.has(`${tripId}:${dayId}`)) setSelectedMapId(id) }} onWorkspaceDayChange={id => setSearchParams({ trip: tripId, day: id, view: 'plan' })} onWorkspaceGuide={intent => { setView('guide'); setDraft(intent === 'extend' ? 'Extend my trip beyond its current end date.' : `Plan Day ${currentDay?.day_number ?? 1} with places for this date.`); requestAnimationFrame(() => document.getElementById('ai-guide-message')?.focus()) }} /></div>}{proposal && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-950">{text("Proposed change")}</h3><span className="rounded-full bg-white px-2 py-1 text-xs font-medium text-amber-900">{text("Preview · not applied")}</span></div><p className="mt-1 text-xs text-slate-600">{text("Available until")} {new Date(proposal.expires_at).toLocaleTimeString()}{text(". Check opening hours before visiting.")}</p>{proposalExpired && <p role="status" className="mt-2 text-sm text-amber-900">{text("This preview expired. Generate a fresh proposal before confirming.")}</p>}<ol className="mt-3 space-y-2">{proposal.items.map(stop => <li key={stop.favorite_id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold text-slate-900">{stop.start_time} · {stop.name}</p><p className="text-slate-600">{stop.duration_minutes} {text("min")}{stop.address ? ` · ${stop.address}` : ''}</p></li>)}</ol><div className="mt-4 grid gap-2"><Button type="button" disabled={apply.isPending || proposalExpired} onClick={() => apply.mutate(proposal.id)} className="bg-[#075b60] text-white hover:bg-[#074a4f]">{apply.isPending ? 'Adding to trip…' : 'Confirm and add to trip'}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { forgetProposal(session.user.id, 'itinerary'); setProposal(null); apply.reset(); checkProposal.reset() }}>{text("Discard preview")}</Button></div>{apply.isError && <div role="alert" className="mt-2 text-sm text-red-700"><p>{apply.error.message} {text("The result may have been saved; check it before generating a new plan.")}</p><Button type="button" size="sm" variant="outline" className="mt-2" disabled={checkProposal.isPending} onClick={() => checkProposal.mutate(proposal.id)}>{text("Check save status")}</Button></div>}{checkProposal.isError && <p role="alert" className="mt-2 text-sm text-red-700">{text("Could not check this proposal. Try again before creating another.")}</p>}</div>}
        </section>
        {tripId && currentDay && directionsTarget && <div className={view === 'map' ? '' : 'hidden'}><WalkingDirections key={`${tripId}:${currentDay.id}:${directionsTarget.id}`} session={session} tripId={tripId} dayId={currentDay.id} target={{ id: directionsTarget.id, name: directionsTarget.title, latitude: directionsTarget.place_latitude!, longitude: directionsTarget.place_longitude! }} onBack={() => setDirectionsTargetId(null)} /></div>}
        <section className={`${view === 'map' && !directionsTarget ? 'block' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`} aria-label={text("Day map")}><div className="p-4"><h2 className="font-bold text-slate-950">{verifiedPreview && !tripId ? 'Destination map' : 'Day map'}</h2><p className="text-sm text-slate-600">{verifiedPreview && !tripId ? currentPreviewRoute ? `${(currentPreviewRoute.distanceMeters / 1000).toFixed(1)} km · ${Math.round(currentPreviewRoute.durationSeconds / 60)} min walking via Mapbox · unsaved preview` : `Browse real places near ${verifiedPreview.destination.name}.` : walking.data?.route ? `${(walking.data.route.distanceMeters / 1000).toFixed(1)} km · ${Math.round(walking.data.route.durationSeconds / 60)} min walking via Mapbox` : 'A walking route appears when the day has two mapped stops.'}</p>{proposal && <p className="mt-1 text-xs text-amber-800">{text("Proposed markers are shown for review. The route will be recalculated after confirmation.")}</p>}</div>{mapPlaces.length ? <div className="h-[55dvh] min-h-72 lg:h-[min(65dvh,36rem)]"><Suspense fallback={<p role="status" className="p-4">{text("Loading map…")}</p>}><MapboxMap renderSelectedPlace={place => <MapPlaceCard session={session} name={place.name} placeId={!tripId ? place.id : mappedStops.find(stop => stop.id === place.id)?.external_place_id} />} center={verifiedPreview && !tripId ? [verifiedPreview.destination.longitude, verifiedPreview.destination.latitude] : [mapPlaces[0].longitude, mapPlaces[0].latitude]} places={mapPlaces} numbered={Boolean(tripId || dayPlans.length)} selectedId={selectedMapId} onSelect={selectWorkspacePlace} onCenterChange={() => undefined} route={verifiedPreview && !tripId ? currentPreviewRoute?.geometry : walking.data?.route?.geometry} /></Suspense></div> : <div className="grid h-48 place-items-center bg-sky-50 p-5 text-center text-sm text-slate-600">{verifiedPreview && !tripId ? 'Choose verified places with your guide to see them on the map.' : 'Choose a trip day with real places to see them on the map.'}</div>}{walking.isError && <p role="alert" className="p-3 text-sm text-red-700">{text("Walking route unavailable.")} <Button variant="outline" size="sm" onClick={() => void walking.refetch()}>{text("Try again")}</Button></p>}<p className="p-3 text-xs text-slate-500">{text("Place data: © OpenStreetMap contributors · Geoapify. Map: © Mapbox.")}</p></section>
      </div>
    </div>
  </div>
}
