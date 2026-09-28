import { placesForGuidedDay } from './guided-day-allocation'
it('spreads 14 unscheduled places over five remaining days', () => {
  const places = Array.from({ length: 14 }, (_, index) => ({ id: `p${index}` }))
  expect(placesForGuidedDay(places, 'd3', ['d1', 'd2', 'd3', 'd4', 'd5'], [])).toHaveLength(3)
})
it('keeps a fixed stop on its own day', () => {
  const places = [{ id: 'fixed' }, { id: 'a' }, { id: 'b' }]
  expect(placesForGuidedDay(places, 'd2', ['d1', 'd2'], [], [{ day_date: 'd2', place_id: 'fixed' }]).map(place => place.id)).toEqual(['fixed', 'a'])
})
