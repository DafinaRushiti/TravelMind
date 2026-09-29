import { resolveSavedRequest } from './saved-request-routing'
type Day = { id: string; day_number: number; date: string; items: unknown[] }
export function tripDayIntent(message: string, days: Day[], selectedId: string, endDate: string) {
  if (/^(?:tell me|explain|what|why|where|who|how|when|which|is|are|does)\b/i.test(message) || /\b(?:do not|don't|dont|never)\s+(?:add|create|extend|switch|plan)\b/i.test(message)) return null
  if (/\b(?:switch|show|open|go to|select)\b.*\bday\b/i.test(message)) {
    if (/\b(?:today|tomorrow)\b/i.test(message)) return null
    const resolved = resolveSavedRequest(`plan ${message}`, days, selectedId)
    const targets = resolved.error ? [] : days.filter(day => resolved.dayIds.some(id => id === day.id))
    return { kind: 'switch' as const, dayId: targets.length === 1 ? targets[0].id : null }
  }
  if (/\bextend\b.*\b(?:trip|days?)\b|\b(?:add|create)\s+(?:(?:a|an|one|two|three|\d+|another|extra|new|more|additional|trip)\s+){0,2}(?:days?|date)\b/i.test(message) && !/\b(?:cafes?|coffees?|sights?|stops?|places?|restaurants?|museums?|attractions?|activities|food|parks?|shopping|breakfast|lunch|dinner|plan|itinerary)\b/i.test(message)) {
    const date = message.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
    const next = new Date(`${endDate}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1)
    return { kind: 'create' as const, date: date ?? (/\b(?:one|1|another|extra|a)\s+day\b/i.test(message) ? next.toISOString().slice(0, 10) : '') }
  }
  if (/\bplan\b.*\bday\b/i.test(message) && !/\b(?:today|tomorrow)\b/i.test(message)) {
    const resolved = resolveSavedRequest(message, days, selectedId)
    const targets = resolved.error ? [] : days.filter(day => resolved.dayIds.some(id => id === day.id))
    if (targets.length === 1 && targets[0].items.length === 0) return { kind: 'empty-plan' as const, day: targets[0] }
  }
  return null
}
