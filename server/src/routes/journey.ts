import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { tripError } from './trips'
import { advanceJourney, JourneyError, journeyActionSchema, readJourney } from '../services/journey-service'
import { explainJourneyStop, resolveJourneyReference, retrieveGuideSources } from '../services/place-guide-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { getGuidePlaceDetails } from '../services/place-service'
import { retrieveWebGuideSources, webGuideEnabled } from '../services/place-web-source-service'

export const journeyRouter = Router()
const ids = z.object({ tripId: z.string().uuid(), dayId: z.string().uuid() })
const base = '/trips/:tripId/days/:dayId/journey'
journeyRouter.use(base, requireAuth)
journeyRouter.get(base, async (request, response) => {
  const parsed = ids.safeParse(request.params)
  if (!parsed.success) return sendError(response, 400, 'INVALID_JOURNEY', 'Invalid trip or day.')
  const { db, userId } = response.locals.auth as AuthContext
  try { const result = await readJourney(db, userId, parsed.data.tripId, parsed.data.dayId); response.json({ journey: result.journey, itineraryChanged: result.itineraryChanged }) }
  catch (cause) {
    if (cause instanceof JourneyError && cause.code === 'JOURNEY_SETUP_REQUIRED') return sendError(response, 503, cause.code, 'Journey data is not set up in this database yet. Contact the project owner to apply the journey migrations.')
    tripError(response, cause)
  }
})
journeyRouter.post(base, async (request, response) => {
  const parsed = ids.safeParse(request.params); const input = journeyActionSchema.safeParse(request.body)
  if (!parsed.success || !input.success) return sendError(response, 400, 'INVALID_JOURNEY', 'Invalid journey action.')
  const { db } = response.locals.auth as AuthContext
  try { response.json({ journey: await advanceJourney(db, parsed.data.tripId, parsed.data.dayId, input.data) }) }
  catch (cause) {
    if (cause instanceof JourneyError && cause.code === 'JOURNEY_SETUP_REQUIRED') return sendError(response, 503, cause.code, 'Journey data is not set up in this database yet. Contact the project owner to apply the journey migrations.')
    if (cause instanceof JourneyError) return sendError(response, cause.code === 'JOURNEY_EMPTY' ? 422 : 409, cause.code, cause.code === 'JOURNEY_CHANGED' ? 'Your itinerary changed. Review it and resume the journey.' : 'Journey progress changed or this action is unavailable. Refresh and try again.')
    tripError(response, cause)
  }
})
const guideBody = z.object({ message: z.string().trim().min(1).max(1000), item_id: z.string().uuid().optional(), language: z.enum(['en', 'sq', 'de']).default('en') }).strict()
journeyRouter.post(base + '/guide', async (request, response) => {
  const parsed = ids.safeParse(request.params); const input = guideBody.safeParse(request.body)
  if (!parsed.success || !input.success) return sendError(response, 400, 'INVALID_GUIDE', 'Invalid guide request.')
  const auth = response.locals.auth as AuthContext
  let owned
  try { owned = await readJourney(auth.db, auth.userId, parsed.data.tripId, parsed.data.dayId) } catch (cause) { return tripError(response, cause) }
  if (!input.data.item_id && (!owned.journey || owned.itineraryChanged)) return sendError(response, 409, 'JOURNEY_REQUIRED', 'Start or resume this journey first.')
  const arrival = /^(?:i(?:['’]m| am)|we(?:['’]re| are))\s+(?:now\s+)?(?:at|in|here at)\b/i.test(input.data.message)
  if (arrival && !input.data.item_id) {
    const matches = resolveJourneyReference(input.data.message, owned.day.items).filter(item => !['visited', 'skipped'].includes(owned.journey?.progress[item.id] ?? ''))
    const messages = {
      en: ['Which stop do you mean? Choose one to confirm your arrival.', 'Confirm your arrival so I can guide you through this stop.', 'I could not match that place to this day. Check the name or select the correct trip day.'],
      sq: ['Cilën ndalesë ke parasysh? Zgjidh njërën për të konfirmuar mbërritjen.', 'Konfirmo mbërritjen që të të udhëzoj në këtë ndalesë.', 'Nuk e gjeta këtë vend në këtë ditë. Kontrollo emrin ose zgjidh ditën e saktë.'],
      de: ['Welchen Stopp meinst du? Wähle einen aus, um deine Ankunft zu bestätigen.', 'Bestätige deine Ankunft, damit ich dich durch diesen Stopp führen kann.', 'Ich konnte diesen Ort diesem Tag nicht zuordnen. Prüfe den Namen oder wähle den richtigen Reisetag.'],
    }[input.data.language]
    return response.json({ kind: 'arrival_choices', choices: matches.map(item => ({ id: item.id, name: item.title })), message: messages[matches.length > 1 ? 0 : matches.length === 1 ? 1 : 2] })
  }
  const stop = owned.day.items.find(item => item.id === (input.data.item_id ?? owned.journey?.current_item_id))
  if (input.data.item_id && !stop) return sendError(response, 404, 'STOP_NOT_FOUND', 'That stop is not in this trip day.')
  if (!stop || (!input.data.item_id && owned.journey?.progress[stop.id] !== 'arrived')) return sendError(response, 409, 'ARRIVAL_REQUIRED', 'Confirm arrival at the current stop before asking its guide.')
  let reservation: string | undefined
  let success = false
  try {
    const [sourceResult, detailResult] = await Promise.allSettled([
      retrieveGuideSources(stop, { destination: owned.trip.destination_name, country: owned.trip.destination_country, category: stop.place_category }),
      stop.external_place_id && stop.place_latitude !== null && stop.place_longitude !== null
        ? getGuidePlaceDetails(stop.external_place_id, stop.title, stop.place_latitude, stop.place_longitude)
        : Promise.resolve(null),
    ])
    let sources = sourceResult.status === 'fulfilled' ? sourceResult.value : []
    const details = detailResult.status === 'fulfilled' ? detailResult.value : null
    if (sources.length || webGuideEnabled()) reservation = await reserveAiUsage(auth.db, auth)
    if (!sources.length && webGuideEnabled()) sources = await retrieveWebGuideSources({ title: stop.title, destination: owned.trip.destination_name, country: owned.trip.destination_country, address: stop.place_address, category: stop.place_category, website: details?.website ?? null })
    const guide = await explainJourneyStop(stop, input.data.message, sources, input.data.language)
    if (!guide.grounded) {
      const location = stop.place_address || [owned.trip.destination_name, owned.trip.destination_country].filter(Boolean).join(', ')
      guide.explanation = input.data.language === 'sq'
        ? `${stop.title} është i listuar në ${location}.` + (details?.description ? `\n\nPërshkrimi nga ofruesi i vendeve: ${details.description}` : '') + '\n\nNuk kam një burim mjaftueshëm të përputhur për të shpjeguar historinë ose veçoritë e këtij vendi. Detajet e ruajtura identifikojnë ndalesën, por nuk verifikojnë menutë, orarin apo pretendimet historike.'
        : input.data.language === 'de'
          ? `${stop.title} ist unter ${location} gelistet.` + (details?.description ? `\n\nBeschreibung des Ortsanbieters: ${details.description}` : '') + '\n\nIch habe keine ausreichend passende Quelle, um die Geschichte oder Merkmale dieses Ortes zu erklären. Die gespeicherten Details identifizieren den Stopp, bestätigen aber keine Speisekarten, Öffnungszeiten oder historischen Angaben.'
          : `${stop.title} is listed at ${location}.` + (details?.description ? `\n\nPlace-provider description: ${details.description}` : '') + '\n\nI do not have a source matched closely enough to explain this location’s history or specific features. The saved place details identify the stop; they do not verify menus, opening hours, or historical claims.'
    }
    success = true
    response.json({ kind: 'explanation', item_id: stop.id, name: stop.title, place: {
      address: stop.place_address,
      category: stop.place_category,
      destination: owned.trip.destination_name,
      country: owned.trip.destination_country,
      provider: stop.place_provider,
      description: details?.description ?? null,
      website: details?.website ?? null,
    }, ...guide })
  } catch (cause) {
    if (cause instanceof AiUsageError) return sendError(response, cause.code === 'UNAVAILABLE' ? 503 : 429, 'AI_USAGE_LIMIT', 'The guide is unavailable or your AI usage limit has been reached. Try again later.')
    sendError(response, 502, 'GUIDE_UNAVAILABLE', 'Place sources or the guide are temporarily unavailable. Your journey progress is saved.')
  } finally { if (reservation) { try { await finishAiUsage(auth.db, reservation, success) } catch { console.error('Guide reservation finalization failed.') } } }
})
