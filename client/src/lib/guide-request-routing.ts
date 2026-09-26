export function isTripWideCorrection(message: string): boolean {
  const text = message.trim().toLowerCase()
  return /\b(?:change|move|update|extend|shorten|correct|make)\b.{0,55}\b(?:trip dates?|arrival date|departure date|start date|end date|destination|city|whole trip|entire trip)\b/.test(text)
    || /\b(?:trip dates?|arrival date|departure date|start date|end date|destination|city|whole trip|entire trip)\b.{0,55}\b(?:instead|to|should be)\b/.test(text)
}

export function requestedTripDay(message: string, days: { date: string }[]): { date: string | null; specified: boolean } {
  const numbered = /\bday\s+([1-9]\d?)\b/i.exec(message)
  if (numbered) return { date: days[Number(numbered[1]) - 1]?.date ?? null, specified: true }
  const ordinal = /\b(first|second|third|fourth|fifth|sixth|seventh)\s+day\b/i.exec(message)
  if (ordinal) return { date: days[['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'].indexOf(ordinal[1].toLowerCase())]?.date ?? null, specified: true }
  const date = /\b\d{4}-\d{2}-\d{2}\b/.exec(message)?.[0]
  return { date: date ?? null, specified: Boolean(date) }
}

export function isDayReplanRequest(message: string): boolean {
  const text = message.trim().toLowerCase()
  return /\b(?:replan|redo|rebuild)\b/.test(text)
    || /\b(?:want|visit|see|eat|shop|focus|plan|make)\b.{0,90}\b(?:malls?|shopping|shops?|restaurants?|food|pasta|cafes?|coffee|sights?|monuments?|museums?|parks?|nature)\b/.test(text)
}

export function dayReplanInterests(message: string): string[] {
  const interests: string[] = []
  if (/\b(?:malls?|shopping|shops?|fashion|boutiques?)\b/i.test(message)) interests.push('shopping')
  if (/\b(?:restaurants?|food|eat|lunch|dinner|pasta|pizza|cuisine)\b/i.test(message)) interests.push('restaurants')
  if (/\b(?:cafes?|coffee|breakfast)\b/i.test(message)) interests.push('cafes')
  if (/\b(?:parks?|nature|gardens?|outdoor)\b/i.test(message)) interests.push('parks')
  if (/\b(?:sights?|monuments?|museums?|architecture|history|art)\b/i.test(message)) interests.push('sights')
  return [...interests, message.trim().slice(0, 60)].slice(0, 8)
}
