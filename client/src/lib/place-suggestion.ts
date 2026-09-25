export function placeSuggestionReason(category: string, interests: string[], destination: string): string {
  const segments = category.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const matchingInterest = interests.find(interest => {
    const words = interest.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return words.length > 0 && words.every(word => segments.includes(word))
  })
  if (matchingInterest) return `Matches your ${matchingInterest} interest according to its Geoapify category.`
  return `Found near verified ${destination}; Geoapify category: ${category || 'unspecified'}.`
}
