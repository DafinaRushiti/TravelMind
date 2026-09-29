import { tripDayIntent } from './trip-day-intent'
const days = [{ id: 'one', day_number: 1, date: '2026-10-01', items: [] }]
it('distinguishes switching, empty planning, and creating', () => {
  expect(tripDayIntent('switch to day one', days, 'one', '2026-10-03')).toMatchObject({ kind: 'switch', dayId: 'one' })
  expect(tripDayIntent('plan day 1', days, 'one', '2026-10-03')).toMatchObject({ kind: 'empty-plan' })
  expect(tripDayIntent('plan an empty day on 2026-10-02', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('switch to day six', days, 'one', '2026-10-03')).toEqual({ kind: 'switch', dayId: null })
  expect(tripDayIntent('extend the trip by one day', days, 'one', '2026-10-03')).toEqual({ kind: 'create', date: '2026-10-04' })
  expect(tripDayIntent('add a day on 2026-10-02', days, 'one', '2026-10-03')).toEqual({ kind: 'create', date: '2026-10-02' })
})
it('does not create a day for place additions or generic day planning', () => {
  expect(tripDayIntent('add breakfast on day 1', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('Add three cafes to the second day', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('add two attractions to day 1', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('create a day plan', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('plan tomorrow', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('switch to the day tomorrow', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('switch to day 99', days, 'one', '2026-10-03')).toEqual({ kind: 'switch', dayId: null })
  expect(tripDayIntent('extend trip', days, 'one', '2026-10-03')).toEqual({ kind: 'create', date: '' })
  expect(tripDayIntent('do not add a day', days, 'one', '2026-10-03')).toBeNull()
  expect(tripDayIntent('how do I add a day?', days, 'one', '2026-10-03')).toBeNull()
})
