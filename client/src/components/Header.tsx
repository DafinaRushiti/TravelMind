import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
    <header className={`flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 sm:gap-6 sm:px-7 ${compact ? 'h-12' : 'h-20'}`}>
      <Button ref={menuButtonRef} type="button" variant="ghost" size="icon" onClick={onOpenMenu} aria-label="Open menu" aria-controls="app-sidebar" aria-expanded={menuOpen} className="shrink-0 text-slate-700 md:hidden"><span aria-hidden="true">☰</span></Button>
      <label className={`relative hidden min-w-0 w-full max-w-xl flex-1 ${compact ? '' : 'sm:block'}`}>
        <span className="sr-only">Search destinations, places, and activities</span>
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <Input type="search" placeholder="Search arrives later" disabled className="h-11 min-w-0 rounded-full border-slate-200 bg-slate-50 pl-12 pr-4 text-sm text-slate-500" />
      </label>

      <div className="ml-auto flex items-center gap-5">
        <p className={`hidden text-right text-xs leading-5 text-slate-500 ${compact ? '' : 'xl:block'}`}>
          Good travels
          <span className="block font-semibold text-slate-700">make a happier you.</span>
        </p>

        <button type="button" disabled title="Notifications arrive later" className={`hidden size-10 place-items-center rounded-full text-slate-400 ${compact ? '' : 'sm:grid'}`} aria-label="Notifications">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7M10 19h4" />
          </svg>
        </button>

        <div className="hidden h-9 w-px bg-slate-200 sm:block" aria-hidden="true" />

        {signoutError && <span role="alert" className="text-xs text-red-700">Could not sign out</span>}
        <Link to="/profile" className="text-sm font-semibold text-teal-700 hover:underline">Profile</Link>
        <Button type="button" variant="outline" size="sm" onClick={signOut}>Sign out</Button>
      </div>
    </header>
  )
}
