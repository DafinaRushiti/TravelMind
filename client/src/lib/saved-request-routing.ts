import { isSavedDayPlanningRequest, requestedSavedDays } from './saved-day-request'
import { savedPlaceAdditionCategory } from './saved-place-addition'

type Day = { id: string; day_number: number; date?: string }
export type SavedAction = 'addition' | 'discovery' | 'revision' | 'day-plan' | 'question' | 'unsupported'

export function resolveSavedRequest(message: string, days: Day[], selectedId: string, timezone?: string, now = new Date()) {
  let text = message
  const numbers = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
  text = text.replace(/\bday\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, (_, word: string) => `day ${numbers.indexOf(word.toLowerCase()) + 1}`)
  const mutation = /\b(?:add+|include|insert|move|reorder|retime|schedule|reschedule|shift|shorten|remove|replace|plan|suggest|create|make|find|search|tired|exhausted|closed|closing|change)\b/i.test(text)
  // Read-only explanations must not be classified from incidental action words.
  const question = /^(?:tell me|explain|what|why|where|who|how|when|which|is|are|does)\b/i.test(text) && !/\b(?:can|could|would|should)\b.{0,20}\b(?:add|move|remove|plan)\b/i.test(text)
  let action: SavedAction = 'question'
  let reason: string | undefined
  if (!question && (mutation || isSavedDayPlanningRequest(text))) {
    if (/\b(?:do not|don't|dont|never)\s+(?:add|remove|move|change|save)\b/i.test(text)) {
      action = 'unsupported'; reason = 'I will not make that change. Use Cancel to end a pending request, or describe the change you want.'
    } else if (/\b(?:add|include)\b.{0,20}\b(?:this|that|the same)\s+(?:museum|place|stop|cafe|restaurant)\b/i.test(text)) {
      action = 'unsupported'; reason = 'To add that exact place to another day, use its verified place choice in Plan or Explore. I cannot guarantee the same venue through category planning; nothing has changed.'
    } else if (/\b(?:extend|another day|new day)\b/i.test(text) || /\badd\b.{0,15}\bday\b/i.test(text) && !/\b(?:place|stop|sight|cafe|coffee|museum|food|restaurant|activity)\b/i.test(text)) {
      action = 'unsupported'; reason = 'To add a trip date, use Day options in Plan. Extending the trip through chat is not available yet.'
    } else if (/\breplace\b/i.test(text) || /\b(?:add|include)\b/i.test(text) && /\b(?:move|remove|reorder|retime|shorten)\b/i.test(text)) {
      action = 'unsupported'; reason = 'I cannot review that combination as one change yet. Request the timing/removal change first, then add the replacement place, or edit the stops in Plan. Nothing has changed.'
    } else if (/\b(?:move|reorder|retime|schedule|reschedule|shift|shorten|remove|tired|exhausted|closed|closing)\b/i.test(text) || /\bchange\b.{0,30}\b(?:plan|route|stop)\b/i.test(text)) action = 'revision'
    else if (isSavedDayPlanningRequest(text)) action = 'addition'
    else if (savedPlaceAdditionCategory(text)) action = 'discovery'
    else if (/\b(?:suggest|plan|create|make)\b.*\b(?:day|itinerary|stops)\b/i.test(text)) action = 'day-plan'
  }
  // Keep implicit fatigue/time adaptation supported without turning venue facts into actions.
  if (!question && /\b(?:only|just|have)\b.{0,30}\b(?:hours?|minutes?)\b.{0,20}\b(?:left|remaining)\b/i.test(text)) action = 'revision'
  if (action !== 'question' && /\b(?:on|next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(text)) return { action, text, dayIds: [], error: 'Specify a trip day or YYYY-MM-DD date so I can select the right day.' }
  if (action !== 'question' && /\btoday\b/i.test(text) && /\btomorrow\b/i.test(text)) return { action, text, dayIds: [], error: 'Please request today and tomorrow separately, or specify their trip day numbers.' }
  let targetDays = requestedSavedDays(text, days, selectedId)
  if (action !== 'question' && /\b(?:today|tomorrow)\b/i.test(text) && !/\bdays?\s+\d+|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day\b/i.test(text)) {
    if (!timezone) return { action, text, dayIds: [], error: 'I need the trip destination timezone to resolve today or tomorrow. Specify a trip day instead.' }
    let localDate: string
    try { localDate = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now) }
    catch { return { action, text, dayIds: [], error: 'Specify a trip day; its destination timezone could not be resolved.' } }
    const date = new Date(`${localDate}T12:00:00Z`)
    if (/\btomorrow\b/i.test(text)) date.setUTCDate(date.getUTCDate() + 1)
    const iso = date.toISOString().slice(0, 10)
    targetDays = days.filter(day => day.date === iso)
    if (targetDays.length === 1) text = text.replace(/\b(?:today|tomorrow)\b/gi, `day ${targetDays[0].day_number}`)
  }
  const dates = text.match(/\b\d{4}-\d{2}-\d{2}\b/g)
  if (action !== 'question' && dates) {
    const datedDays = days.filter(day => dates.includes(day.date ?? ''))
    if (/\bdays?\s+\d+|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day\b/i.test(text) && JSON.stringify(datedDays.map(day => day.id)) !== JSON.stringify(targetDays.map(day => day.id))) return { action, text, dayIds: [], error: 'The day number and date point to different days. Specify which one you want.' }
    targetDays = datedDays
  }
  const error = action !== 'question' && action !== 'unsupported' && (!targetDays.length || dates?.some(date => !days.some(day => day.date === date))) ? 'That date or day is not in this trip. Choose an existing day in Plan; use Day options to add a date.' : action === 'revision' && targetDays.length > 1 ? 'I can review changes to one saved day at a time. Specify one day, or edit multiple days in Plan.' : undefined
  return { action, text, dayIds: targetDays.map(day => day.id), error, reason }
}
