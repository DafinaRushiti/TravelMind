import { Button } from '@/components/ui/button'
import { useState, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { LanguageSelect } from './LanguageSelect'
import { useLanguage } from '@/lib/language'

interface HeaderProps { onOpenMenu: () => void; menuOpen: boolean; menuButtonRef?: RefObject<HTMLButtonElement>; compact?: boolean }

export function Header({ onOpenMenu, menuOpen, menuButtonRef, compact = false }: HeaderProps) {
  const navigate = useNavigate()
  const [signoutError, setSignoutError] = useState(false)
  const { t } = useLanguage()
  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) setSignoutError(true)
    else navigate('/login', { replace: true })
  }
  return (
    <header className={`flex shrink-0 items-center gap-3 border-b border-[#d7e2da] bg-[#fcfbf8] px-4 sm:gap-6 sm:px-7 ${compact ? 'h-12' : 'h-16'}`}>
      <Button ref={menuButtonRef} type="button" variant="ghost" size="icon" onClick={onOpenMenu} aria-label="Open menu" aria-controls="app-sidebar" aria-expanded={menuOpen} className="shrink-0 text-slate-700 md:hidden"><span aria-hidden="true">☰</span></Button>
      <Link to="/" className="hidden text-sm font-bold text-slate-900 hover:text-teal-800 sm:block">TravelMind</Link>

      <div className="ml-auto flex items-center gap-2 sm:gap-5">
        {!compact && <Link to="/ai-guide" className="hidden text-sm font-semibold text-teal-800 hover:underline sm:block">{t('planTrip')}</Link>}

        {signoutError && <span role="alert" className="text-xs text-red-700">{t('signOutError')}</span>}
        <LanguageSelect compact />
        <Link to="/settings" className="hidden text-sm font-semibold text-teal-700 hover:underline sm:block">{t('settings')}</Link>
        <Button type="button" variant="outline" size="sm" onClick={signOut}>{t('signOut')}</Button>
      </div>
    </header>
  )
}
