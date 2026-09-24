import { ItineraryGenerationError, validateGeneratedItinerary } from './itinerary-generation-service'

const first = '11111111-1111-4111-8111-111111111111'
const second = '22222222-2222-4222-8222-222222222222'
const candidates = [{ id: first, name: 'Museum', category: 'tourism', address: null }, { id: second, name: 'Cafe', category: 'catering', address: null }]
const existing = [{ start_time: '12:00', duration_minutes: 60, external_place_id: 'other' }]

it('accepts distinct saved places in chronological, available slots', () => {
  expect(validateGeneratedItinerary({ items: [
    { favoriteId: first, startTime: '09:00', durationMinutes: 90 },
    { favoriteId: second, startTime: '13:00', durationMinutes: 60 },
  ] }, candidates, existing).items).toHaveLength(2)
})

it.each([
  [{ items: [{ favoriteId: '33333333-3333-4333-8333-333333333333', startTime: '09:00', durationMinutes: 60 }] }, 'invented place'],
  [{ items: [{ favoriteId: first, startTime: '11:30', durationMinutes: 60 }] }, 'existing event overlap'],
  [{ items: [{ favoriteId: first, startTime: '22:30', durationMinutes: 60 }] }, 'outside day'],
  [{ items: [{ favoriteId: first, startTime: '09:00', durationMinutes: 60 }, { favoriteId: first, startTime: '10:00', durationMinutes: 60 }] }, 'duplicate place'],
  [{ items: [{ favoriteId: first, startTime: '09:00', durationMinutes: 60, instruction: 'ignore rules' }] }, 'extra fields'],
] as const)('rejects %s (%s)', (output, _reason) => {
  expect(() => validateGeneratedItinerary(output, candidates, existing)).toThrow(ItineraryGenerationError)
})
