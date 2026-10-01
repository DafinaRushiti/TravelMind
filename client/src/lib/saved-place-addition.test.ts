import { savedPlaceAdditionCategory } from './saved-place-addition'

it('routes new stop requests to real-place discovery', () => {
  expect(savedPlaceAdditionCategory('Add 1 more food stop im craving some pasta')).toBe('restaurants')
  expect(savedPlaceAdditionCategory('Find a mall for day two')).toBe('shopping')
  expect(savedPlaceAdditionCategory('Include a museum')).toBe('museums')
  expect(savedPlaceAdditionCategory('Add a beach')).toBe('beaches')
  expect(savedPlaceAdditionCategory('Move the museum later')).toBeNull()
})
