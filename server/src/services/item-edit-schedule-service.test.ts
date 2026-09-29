import { cascadeItemTimes } from './item-edit-schedule-service'
const stops = [
  { id: 'one', title: 'Cafe', start_time: '08:00', duration_minutes: 60, is_fixed: false },
  { id: 'two', title: 'Sight', start_time: '09:00', duration_minutes: 30, is_fixed: false },
  { id: 'three', title: 'Park', start_time: '10:00', duration_minutes: 30, is_fixed: false },
]
it('shifts later stops in place including rounded walking time', () => {
  expect(cascadeItemTimes(stops, 'one', '09:00', 70, [480, 1140]).map(item => item.start_time)).toEqual(['09:00', '10:18', '11:07'])
})
it('keeps later gaps when a visit becomes shorter', () => {
  expect(cascadeItemTimes(stops, 'one', '08:00', 15, [480, 1140]).map(item => item.start_time)).toEqual(['08:00', '09:00', '10:00'])
})
it('rejects fixed booking conflicts without changing input', () => {
  const fixed = stops.map(item => ({ ...item, is_fixed: item.id === 'two' }))
  expect(() => cascadeItemTimes(fixed, 'one', '09:00', 70, [480, 1140])).toThrow(/fixed/)
  expect(fixed[1].start_time).toBe('09:00')
})
it('protects completed visits and rejects an edit that overlaps an earlier stop', () => {
  expect(() => cascadeItemTimes(stops, 'one', '09:00', 70, [480, 1140], new Set(['one']))).toThrow(/completed/)
  expect(() => cascadeItemTimes(stops, 'two', '08:30', 30, [480, 1140])).toThrow(/earlier/)
})
it('blocks schedules crossing midnight and missing visit durations', () => {
  expect(() => cascadeItemTimes(stops, 'one', '23:00', 70, [480, 1140])).toThrow(/midnight/)
  expect(() => cascadeItemTimes(stops, 'one', '09:00', null, [480, 1140])).toThrow(/duration/)
})

it('leaves a final unscheduled stop flexible', () => {
  const items = [...stops, { ...stops[2], id: 'flexible', start_time: null, duration_minutes: null }]
  expect(cascadeItemTimes(items, 'one', '09:00', 70, [480, 1140, 180]).at(-1)?.start_time).toBeNull()
})
