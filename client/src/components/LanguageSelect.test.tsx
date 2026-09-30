import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageSelect } from './LanguageSelect'
import { LanguageProvider, translatePlanningQuestion, useLanguage } from '../lib/language'
import { displayDate } from '../lib/presentation'

function PlanningPrompt() {
  const { t } = useLanguage()
  return <p>{translatePlanningQuestion('When does your trip start, and how many days will you be there?', t)}</p>
}

function LocalizedDate() {
  useLanguage()
  return <p>{displayDate('2026-10-01')}</p>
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

  it('updates home date formatting immediately when the language changes', () => {
    render(<LanguageProvider><LanguageSelect /><LocalizedDate /></LanguageProvider>)
    expect(screen.getByText('1 Oct 2026')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'de' } })
    expect(screen.queryByText('1 Oct 2026')).not.toBeInTheDocument()
    expect(screen.getByText('1. Okt. 2026')).toBeInTheDocument()
  })
})
