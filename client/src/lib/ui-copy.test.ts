import { uiCopy } from './ui-copy'
import { localizedApiError } from './localized-api-error'

it('translates journey actions without changing provider place names', () => {
  expect(uiCopy('Start Journey', 'sq')).toBe('Nis udhëtimin')
  expect(uiCopy('Finish day', 'de')).toBe('Tag beenden')
  expect(uiCopy('Start Journey', 'en')).toBe('Start Journey')
})

it('translates Home labels and preserves English fallback keys', () => {
  expect(uiCopy('Welcome back', 'sq')).toBe('Mirë se u ktheve')
  expect(uiCopy('New places, deeper stories. Where will you go next?', 'de')).toBe('Neue Orte, tiefere Geschichten. Wohin geht deine nächste Reise?')
  expect(uiCopy('A provider-supplied place name', 'sq')).toBe('A provider-supplied place name')
})

it('uses error codes for localized API feedback and never shows an unknown English server message', () => {
  expect(localizedApiError('Trip day not found.', 'DAY_NOT_FOUND', 'de')).toBe('Reisetag nicht gefunden.')
  expect(localizedApiError('Internal diagnostics', 'UNKNOWN', 'sq')).not.toContain('Internal diagnostics')
  expect(localizedApiError('Trip day not found.', 'DAY_NOT_FOUND', 'en')).toBe('Trip day not found.')
})
