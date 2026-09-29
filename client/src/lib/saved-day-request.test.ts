import { delegatesSavedPlanning, approvesSavedPlan, isSavedDayPlanningRequest, requestedSavedDays } from './saved-day-request'
const days = [{ id: 'first', day_number: 1 }, { id: 'second', day_number: 2 }, { id: 'third', day_number: 3 }]
it.each([
  'can you addd more places on day 2 and day 3 please you pick what you think is the best from food i want 2 food places 1 coffe and 2 sights',
  'Add two restaurants, a café and two sights',
  'One café, two sights, breakfast and dinner please',
])('routes the mixed request to verified planning: %s', message => expect(isSavedDayPlanningRequest(message)).toBe(true))
it('keeps both requested days and rejects a nonexistent day', () => {
  expect(requestedSavedDays('day 2 and day 3', days, 'first').map(day => day.id)).toEqual(['second', 'third'])
  expect(requestedSavedDays('days 2 and 3', days, 'first')).toHaveLength(2)
  expect(requestedSavedDays('day 7', days, 'first')).toEqual([])
})
it.each(['yes please addd them', 'sure do it', 'add those then'])('recognizes contextual approval: %s', message => expect(approvesSavedPlan(message)).toBe(true))
it('does not treat ordinary questions or rejection as planning or approval', () => {
  expect(isSavedDayPlanningRequest('What is the history of this cafe?')).toBe(false)
  expect(approvesSavedPlan('do not add them')).toBe(false)
})

it.each([
 'hey i want for the second day to add a new caffe at 8 o clock',
 'Add a museum on the third day',
 'Please add one coffee stop at 15:00',
])('routes a single-stop addition to verified planning: %s', message => expect(isSavedDayPlanningRequest(message)).toBe(true))
it('targets an ordinal day even when another day is selected', () => {
 expect(requestedSavedDays('add a caffe for the second day', days, 'first').map(day => day.id)).toEqual(['second'])
 expect(requestedSavedDays('add a sight on the fourth day', days, 'first')).toEqual([])
})

it('keeps delegation separate from permission to save a proposal', () => {
 expect(delegatesSavedPlanning('u should do it for me')).toBe(true)
 expect(delegatesSavedPlanning('can you do that for me please')).toBe(true)
 expect(delegatesSavedPlanning('do not do it')).toBe(false)
 expect(approvesSavedPlan('u should do it for me')).toBe(false)
})
it('keeps untimed choice requests on the existing discovery path', () => {
 expect(isSavedDayPlanningRequest('Add 1 more food stop im craving some pasta')).toBe(false)
})

it.each(['Can we add a stop?', 'Can we add a place?', 'Add another activity for the second day'])('uses the same planning flow for stop/place/activity: %s', message => expect(isSavedDayPlanningRequest(message)).toBe(true))
