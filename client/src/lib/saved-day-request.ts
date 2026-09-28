export function isSavedDayPlanningRequest(message: string) {
  const words = message.toLowerCase().replace(/\badd+\b/g, 'add')
  const categories = [/\b(?:food|meals?|restaurants?|breakfast|lunch|dinner)\b/, /\b(?:cof+e+e?|caf[eé]s?|caffes?)\b/, /\b(?:sights?|spots?|attractions?)\b/].filter(pattern => pattern.test(words)).length
  return categories >= 2 && /\b(?:want|like|visit|vist|choose|pick|plan|add|breakfast|dinner|please)\b/.test(words)
}

export function requestedSavedDays<T extends { id: string; day_number: number }>(message: string, days: T[], selectedId: string): T[] {
  const references = [...message.matchAll(/\bdays?\s+(\d+)(?:\s*(?:and|&)\s*(\d+))?/gi)].flatMap(match => [match[1], match[2]].filter(Boolean).map(Number))
  if (!references.length) return days.filter(day => day.id === selectedId)
  if (references.some(number => !days.some(day => day.day_number === number))) return []
  return days.filter(day => references.includes(day.day_number))
}

export function approvesSavedPlan(message: string) {
  return /^(?:yes(?: please)?(?:[, ]+(?:add+|save|confirm)(?: (?:them|those|it|the proposal))?)?|sure(?:[, ]+(?:do it|add+ (?:them|those)))?|add+ (?:them|those)(?: then)?|confirm|save it)[.!\s]*$/i.test(message.trim())
}
