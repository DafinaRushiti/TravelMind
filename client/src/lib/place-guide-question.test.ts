import { placeGuideTarget } from './place-guide-question'
const stops = [{ id: 'one', title: 'Giacomo Arengario' }]
it('answers city and general questions without tying them to a selected place', () => {
 expect(placeGuideTarget('why is milan famous', 'Milan', stops, 'one')).toBeNull()
 expect(placeGuideTarget('what should I eat?', 'Milan', stops, 'one')).toBeNull()
 expect(placeGuideTarget('tell me about this city', 'Milan', stops, 'one')).toBeNull()
})
it('retains explicitly selected place follow-ups without requiring a started journey', () => {
 expect(placeGuideTarget('why was it built?', 'Milan', stops, 'one')).toBe('one')
 expect(placeGuideTarget('Tell me about Giacomo Arengario', 'Milan', stops, null)).toBe('one')
 expect(placeGuideTarget('tell me more', 'Milan', stops, 'one')).toBe('one')
 expect(placeGuideTarget('why was it built?', 'Milan', stops, null)).toBeNull()
})
