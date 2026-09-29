import { resolveSavedRequest } from './saved-request-routing'
const days = [{ id: 'first', day_number: 1, date: '2026-09-29' }, { id: 'second', day_number: 2, date: '2026-09-30' }, { id: 'third', day_number: 3, date: '2026-10-01' }]
const now = new Date('2026-09-30T00:30:00Z')
function resolve(text: string) { return resolveSavedRequest(text, days, 'third', 'America/New_York', now) }

it.each(['Explain this museum', 'Why was this cafe closed?', 'Tell me more about removing the old city walls', 'Where is the museum?'])('keeps the factual question read-only: %s', text => {
  expect(resolve(text)).toMatchObject({ action: 'question', error: undefined })
})
it.each(['Add a museum to day 1', 'Please add a sight for the first day', 'Add a cafe on day one'])('uses an explicit day instead of selection: %s', text => {
  expect(resolve(text)).toMatchObject({ action: 'addition', dayIds: ['first'] })
})
it('resolves tomorrow from the destination date rather than UTC or selected day', () => {
  expect(resolve('Add a cafe tomorrow')).toMatchObject({ action: 'addition', dayIds: ['second'], text: 'Add a cafe day 2' })
  expect(resolve('Add a cafe today')).toMatchObject({ dayIds: ['first'] })
  expect(resolve('Add a cafe tomorrow on day 1')).toMatchObject({ dayIds: ['first'] })
})
it('asks rather than guessing an unavailable day, timezone or multi-day revision', () => {
  expect(resolve('Add a sight on day 9').error).toBeTruthy()
  expect(resolveSavedRequest('Add a sight tomorrow', days, 'third').error).toBeTruthy()
  expect(resolve('Move coffee on day 1 and day 2 to 11:00').error).toBeTruthy()
  expect(resolve('Add a sight on 2026-10-10').error).toBeTruthy()
})
it('supports date targets, ordinary discovery, mixed categories and day planning', () => {
  expect(resolve('Move coffee on 2026-09-30 to 11:00')).toMatchObject({ action: 'revision', dayIds: ['second'] })
  expect(resolve('Add 1 more food stop im craving some pasta').action).toBe('discovery')
  expect(resolve('One cafe, two sights, breakfast and dinner please').action).toBe('addition')
  expect(resolve('Suggest a day plan').action).toBe('day-plan')
})
it.each(['Move coffee to 16:00 and replace the museum', 'Remove the cafe and add a sight', 'Add another day', 'Add this museum tomorrow', "Don't add a cafe"])('does not silently execute part of %s', text => {
  expect(resolve(text)).toMatchObject({ action: 'unsupported', reason: expect.any(String) })
})
it.each(['I am tired; shorten the rest', 'This museum is closed', 'I only have 2 hours left'])('supports adaptation: %s', text => {
  expect(resolve(text).action).toBe('revision')
})


it('clarifies conflicting date references rather than picking a day', () => {
  expect(resolve('Add a sight on day 1 on 2026-09-30').error).toContain('different days')
  expect(resolve('Add a sight next Monday').error).toContain('Specify a trip day')
})
