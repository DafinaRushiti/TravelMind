import { Button } from '@/components/ui/button'
import { useState, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

interface HeaderProps { onOpenMenu: () => void; menuOpen: boolean; menuButtonRef?: RefObject<HTMLButtonElement>; compact?: boolean }

export function Header({ onOpenMenu, menuOpen, menuButtonRef, compact = false }: HeaderProps) {
  const navigate = useNavigate()
  const [signoutError, setSignoutError] = useState(false)
  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) setSignoutError(true)
    else navigate('/login', { replace: true })
  }
  return (
    <header className={`flex shrink-0 items-center gap-3 border-b border-[#d7e2da] bg-[#f7f5ee] px-4 sm:gap-6 sm:px-7 ${compact ? 'h-12' : 'h-20'}`}>
      <Button ref={menuButtonRef} type="button" variant="ghost" size="icon" onClick={onOpenMenu} aria-label="Open menu" aria-controls="app-sidebar" aria-expanded={menuOpen} className="shrink-0 text-slate-700 md:hidden"><span aria-hidden="true">☰</span></Button>
      <Link to="/" className="hidden text-sm font-bold text-slate-900 hover:text-teal-800 sm:block">TravelMind</Link>

      <div className="ml-auto flex items-center gap-5">
        {!compact && <Link to="/ai-guide" className="hidden text-sm font-semibold text-teal-800 hover:underline sm:block">Plan a trip</Link>}

        {signoutError && <span role="alert" className="text-xs text-red-700">Could not sign out</span>}
        <Link to="/settings" className="text-sm font-semibold text-teal-700 hover:underline">Settings</Link>
        <Button type="button" variant="outline" size="sm" onClick={signOut}>Sign out</Button>
      </div>
    </header>
  )
}
