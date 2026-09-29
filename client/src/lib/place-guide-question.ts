const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
// Use sourced place guidance only when the question actually refers to a stop.
// Broader questions stay in normal chat, even during an active journey.
export function placeGuideTarget(message: string, destination: string | undefined, stops: { id: string; title: string }[], selectedId: string | null): string | null {
 const words = normalize(message)
 const named = stops.find(stop => normalize(stop.title).length > 2 && (` ${words} `).includes(` ${normalize(stop.title)} `))
 if (named) return named.id
 if ((destination && (` ${words} `).includes(` ${normalize(destination)} `)) || /\b(city|town|country|destination)\b/.test(words)) return null
 if (selectedId && stops.some(stop => stop.id === selectedId) && /\b(this|that|it|its|here|more|story|history|architecture)\b/.test(words)) return selectedId
 return null
}
