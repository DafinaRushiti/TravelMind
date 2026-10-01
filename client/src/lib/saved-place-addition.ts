export type SavedPlaceCategory = 'sights' | 'restaurants' | 'cafes' | 'parks' | 'shopping' | 'museums' | 'beaches'

export function savedPlaceAdditionCategory(message: string): SavedPlaceCategory | null {
  if (!/\b(add|include|insert|find|suggest)\b/i.test(message)) return null
  if (/\b(pasta|pizza|food|restaurant|dinner|lunch|eat)\b/i.test(message)) return 'restaurants'
  if (/\b(coffee|cafe|cafes|café|cafés)\b/i.test(message)) return 'cafes'
  if (/\b(mall|shopping|shop|shops)\b/i.test(message)) return 'shopping'
  if (/\b(beach|beaches|seaside)\b/i.test(message)) return 'beaches'
  if (/\b(museum|museums|galler(?:y|ies)|theatre|theater|art centre|arts center)\b/i.test(message)) return 'museums'
  if (/\b(park|garden|nature)\b/i.test(message)) return 'parks'
  if (/\b(monument|sight|cathedral|church|attraction)\b/i.test(message)) return 'sights'
  return /\b(place|stop|activity)\b/i.test(message) ? 'sights' : null
}
