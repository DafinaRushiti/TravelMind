import { placeSuggestionReason } from './place-suggestion'

it('explains only matches supported by provider category data', () => {
  expect(placeSuggestionReason('tourism.museum.art', ['art'], 'Barcelona')).toContain('Matches your art interest')
  expect(placeSuggestionReason('tourism.museum', ['architecture'], 'Barcelona')).toBe('Found near verified Barcelona; Geoapify category: tourism.museum.')
})
