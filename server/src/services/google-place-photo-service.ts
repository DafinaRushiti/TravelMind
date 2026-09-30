import { z } from 'zod'
import { getPlaceDetails } from './place-service'

const responseSchema = z.object({ places: z.array(z.object({
  id: z.string().min(1).max(300), displayName: z.object({ text: z.string().max(300) }),
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
})).max(3).default([]) })
// Only Google place IDs are retained; never cache Google photos or photo resource names.
const matches = new Map<string, { id: string | null; expires: number }>()
const pending = new Map<string, Promise<string | null>>()
let usage = { day: '', count: 0 }

function words(name: string) {
  const aliases: Record<string, string> = { aquaeductus: 'aqueduct', aqueducte: 'aqueduct', acueducto: 'aqueduct', romanus: 'roman', roma: 'roman', romano: 'roman', musee: 'museum', museo: 'museum', museu: 'museum', jardin: 'garden', jardim: 'garden', torre: 'tower', tour: 'tower', pont: 'bridge', puente: 'bridge', ponte: 'bridge', placa: 'square', plaza: 'square', praca: 'square', saint: 'saint', sant: 'saint', san: 'saint', jose: 'joseph', josep: 'joseph' }
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(word => word.length > 2 && !['the', 'des', 'del', 'les', 'las', 'los'].includes(word)).map(word => aliases[word] ?? word) ?? []
}
export function photoPlaceMatch(place: { name: string; alternateNames?: string[]; latitude: number; longitude: number }, candidate: z.infer<typeof responseSchema>['places'][number]): number | null {
  const scores = [place.name, ...(place.alternateNames ?? [])].map(name => {
  const expected = new Set(words(name)), actual = new Set(words(candidate.displayName.text))
  if (!expected.size || !actual.size) return null
  const shared = [...expected].filter(word => actual.has(word)).length
  const similarity = 2 * shared / (expected.size + actual.size)
  const meters = Math.hypot((candidate.location.latitude - place.latitude) * 111_000, (candidate.location.longitude - place.longitude) * 111_000 * Math.cos(place.latitude * Math.PI / 180))
  // Nearby alone is insufficient: a plaque must not inherit a nearby museum's photos.
  return meters <= 350 && similarity >= 0.7 ? similarity - meters / 3500 : null
  }).filter((score): score is number => score !== null)
  return scores.length ? Math.max(...scores) : null
}

async function findMatch(placeId: string, key: string): Promise<string | null> {
  const place = await getPlaceDetails(placeId)
  const today = new Date().toISOString().slice(0, 10)
  if (usage.day !== today) usage = { day: today, count: 0 }
  // Additional process guard only. Google Cloud quotas remain the billing boundary.
  if (usage.count >= 100) return null
  const queries = [...new Set([place.name, ...(place.alternateNames ?? [])])].slice(0, 2)
  const found = new Map<string, { id: string; score: number }>()
  for (const name of queries) {
  if (usage.count >= 100) break
  usage.count++
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.location' },
    body: JSON.stringify({ textQuery: `${name} ${place.address ?? ''}`, pageSize: 3, locationBias: { circle: { center: { latitude: place.latitude, longitude: place.longitude }, radius: 350 } } }),
  })
  if (!response.ok) throw new Error('Google place matching unavailable')
  const results = responseSchema.parse(await response.json() as unknown).places
    .map(candidate => ({ id: candidate.id, score: photoPlaceMatch(place, candidate) }))
    .filter((candidate): candidate is { id: string; score: number } => candidate.score !== null)
  for (const result of results) found.set(result.id, result)
  if (found.size) break
  }
  const candidates = [...found.values()].sort((a, b) => b.score - a.score)
  const id = candidates[0] && (!candidates[1] || candidates[0].score - candidates[1].score >= 0.12) ? candidates[0].id : null
  if (matches.size >= 500) matches.delete(matches.keys().next().value ?? '')
  matches.set(placeId, { id, expires: Date.now() + (id ? 24 : 1) * 60 * 60 * 1000 })
  return id
}

export async function getGooglePhotoPlaceId(placeId: string): Promise<string | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim()
  if (!key) return null
  const cached = matches.get(placeId)
  if (cached && cached.expires > Date.now()) return cached.id
  const current = pending.get(placeId)
  if (current) return current
  const request = findMatch(placeId, key).finally(() => pending.delete(placeId))
  pending.set(placeId, request)
  return request
}
