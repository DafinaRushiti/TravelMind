import { dayReplanInterests, isDayReplanRequest, isTripWideCorrection, requestedTripDay, tripWideStopTarget } from './guide-request-routing'

const days = [{ date: '2026-10-15' }, { date: '2026-10-16' }, { date: '2026-10-17' }]

it('understands a trip-wide number of places per day', () => {
  expect(tripWideStopTarget('Can we add like 5 places for each day instead?')).toBe(5)
  expect(tripWideStopTarget('I want five stops a day')).toBe(5)
  expect(tripWideStopTarget('Move lunch later on day 2')).toBeNull()
  expect(tripWideStopTarget('Six stops total for the whole trip, not six stops each day')).toBeNull()
  expect(tripWideStopTarget('Not five each day; I want six stops altogether')).toBeNull()
})

it('routes clear trip-wide corrections back to the planning brief', () => {
  expect(isTripWideCorrection('Change the departure date to October 18')).toBe(true)
  expect(isTripWideCorrection('Update the destination to Rome')).toBe(true)
  expect(isTripWideCorrection('Make the entire trip more relaxed')).toBe(true)
  expect(isTripWideCorrection('Replace the museum on day 2 with a mall')).toBe(false)
  expect(isTripWideCorrection('Move lunch later on day 3')).toBe(false)
})

it('recognizes category-focused day replans without treating a time change as a new place search', () => {
  expect(isDayReplanRequest('Make day 2 about malls and pasta')).toBe(true)
  expect(isDayReplanRequest('Replan the third day')).toBe(true)
  expect(isDayReplanRequest('Move lunch later on day 2')).toBe(false)
  expect(dayReplanInterests('Make day 2 about malls and pasta')).toEqual(['shopping', 'restaurants', 'Make day 2 about malls and pasta'])
})

it('targets numbered, ordinal, and dated days without silently falling back', () => {
  expect(requestedTripDay('Replace lunch on day 2', days)).toEqual({ date: '2026-10-16', specified: true })
  expect(requestedTripDay('Make the third day slower', days)).toEqual({ date: '2026-10-17', specified: true })
  expect(requestedTripDay('Move lunch on 2026-10-16', days)).toEqual({ date: '2026-10-16', specified: true })
  expect(requestedTripDay('Replace lunch on day 8', days)).toEqual({ date: null, specified: true })
  expect(requestedTripDay('Move lunch later', days)).toEqual({ date: null, specified: false })
})
