import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageSelect } from './LanguageSelect'
import { LanguageProvider, translatePlanningQuestion, useLanguage } from '../lib/language'

function PlanningPrompt() {
  const { t } = useLanguage()
  return <p>{translatePlanningQuestion('When does your trip start, and how many days will you be there?', t)}</p>
}

describe('language preference', () => {
  afterEach(() => { localStorage.removeItem('travelmind-language'); document.documentElement.lang = 'en' })

  it('changes immediately and persists after the selector remounts', async () => {
    const first = render(<LanguageProvider><LanguageSelect /></LanguageProvider>)
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'sq' } })
    await waitFor(() => expect(document.documentElement.lang).toBe('sq'))
    expect(localStorage.getItem('travelmind-language')).toBe('sq')
    first.unmount()
    render(<LanguageProvider><LanguageSelect /></LanguageProvider>)
    expect(screen.getByRole('combobox', { name: 'Gjuha' })).toHaveValue('sq')
  })

  it('updates an active planning question when the language changes', () => {
    render(<LanguageProvider><LanguageSelect /><PlanningPrompt /></LanguageProvider>)
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'de' } })
    expect(screen.getByText('Wann beginnt deine Reise und wie viele Tage bleibst du?')).toBeInTheDocument()
  })
})
