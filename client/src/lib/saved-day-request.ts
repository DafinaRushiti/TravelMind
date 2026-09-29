export function isSavedDayPlanningRequest(message: string) {
  const words = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\badd+\b/g, 'add')
  const categories = [/\b(?:food|meals?|restaurants?|breakfast|lunch|dinner)\b/, /\b(?:cof+e+e?|caf[eé]s?|caffes?)\b/, /\b(?:sights?|spots?|attractions?)\b/].filter(pattern => pattern.test(words)).length
  const contextual = /\b(?:day|today|tomorrow|at|clock|choose|pick)\b|\bfor me\b/.test(words) || categories === 0 && /\b(?:stops?|places?|activit(?:y|ies))\b/.test(words)
  return (categories >= 2 || /\b(?:add|include|insert)\b/.test(words) && contextual && /\b(?:caf+e+s?|cof+e+e?|coffee|restaurants?|food|meals?|breakfast|lunch|dinner|sights?|spots?|attractions?|museums?|monuments?|parks?|stops?|places?|activit(?:y|ies))\b/.test(words)) && /\b(?:want|like|visit|vist|choose|pick|plan|add|breakfast|dinner|please)\b/.test(words)
}

export function requestedSavedDays<T extends { id: string; day_number: number }>(message: string, days: T[], selectedId: string): T[] {
  const references = [...message.matchAll(/\bdays?\s+(\d+)(?:\s*(?:and|&)\s*(\d+))?/gi)].flatMap(match => [match[1], match[2]].filter(Boolean).map(Number))
  const ordinals = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
  for (const match of message.matchAll(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day\b/gi)) references.push(ordinals.indexOf(match[1].toLowerCase()) + 1)
  if (!references.length) return days.filter(day => day.id === selectedId)
  if (references.some(number => !days.some(day => day.day_number === number))) return []
  return days.filter(day => references.includes(day.day_number))
}

export function approvesSavedPlan(message: string) {
  return /^(?:yes(?: please)?(?:[, ]+(?:add+|save|confirm)(?: (?:them|those|it|the proposal))?)?|sure(?:[, ]+(?:do it|add+ (?:them|those)))?|add+ (?:them|those)(?: then)?|confirm|save it)[.!\s]*$/i.test(message.trim())
}

export function delegatesSavedPlanning(message: string) {
  return /^(?:(?:you|u) (?:should|can|must) |(?:can|could|would) (?:you|u) )?(?:do (?:it|that|this)|add (?:it|that|this))(?: for me)?(?: please)?[.!?\s]*$/i.test(message.trim())
}
