import { correctPendingDays, pendingPreferences, pendingReply, type PendingSavedRequest } from './pending-saved-request'

const task: PendingSavedRequest = { id: 1, tripId: 'trip', dayIds: ['day-1'], original: 'Add two places for day 1 at 15:00', answers: ['a cafe at 16:00', 'actually sight'], phase: 'clarifying' }

it('keeps quantities and time answers when correcting day and category', () => {
  const corrected = correctPendingDays(task, ['day-2'])
  expect(corrected.dayIds).toEqual(['day-2'])
  expect(pendingPreferences(corrected)).toBe('Add two places for the requested day at 15:00 Additional details: a cafe at 16:00. Clarification: actually sight')
  expect(task.dayIds).toEqual(['day-1'])
})

it.each(['sight', 'a cafe at 08:00 please', 'Actually park', 'surprise me', 'at 3 pm'])('accepts the short answer %s', text => {
  expect(pendingReply(text)).toBe('answer')
})

it.each(['Explain this museum', 'Where is the cafe?', 'How long is the walk?', 'Move coffee to 11:00'])('does not capture the unrelated action/question %s', text => {
  expect(pendingReply(text)).toBe('other')
})

it('recognizes cancellation and explicit day corrections', () => {
  expect(pendingReply('Cancel')).toBe('cancel')
  expect(pendingReply('Actually Day 2')).toBe('day')
})
