import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Header } from '../components/Header'
import { Sidebar } from '../components/Sidebar'
import { useLocation } from 'react-router-dom'

interface DashboardLayoutProps {
  children: ReactNode
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const isWorkspace = useLocation().pathname === '/ai-guide'
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    closeButtonRef.current?.focus()
    function handleMenuKeys(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
      if (event.key !== 'Tab') return
      const focusable = [...(document.getElementById('app-sidebar')?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])]
        .filter(element => element.getClientRects().length > 0)
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', handleMenuKeys)
    return () => { window.removeEventListener('keydown', handleMenuKeys); menuButtonRef.current?.focus() }
  }, [menuOpen])

  return (
    <div className={`flex min-w-0 bg-[#e8efeb] text-slate-950 ${isWorkspace ? 'h-dvh overflow-hidden' : 'min-h-screen'}`}>
      {menuOpen && <button type="button" className="fixed inset-0 z-30 bg-slate-950/35 md:hidden" aria-label="Close menu overlay" onClick={() => setMenuOpen(false)} />}
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} closeButtonRef={closeButtonRef} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header compact={isWorkspace} onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} menuButtonRef={menuButtonRef} />
        <main className={`min-w-0 flex-1 bg-[radial-gradient(ellipse_at_top_right,_#d1e9e3_0%,_#edf2eb_42%,_#f4f0e8_100%)] ${isWorkspace ? 'min-h-0 overflow-hidden p-2 sm:p-3' : 'overflow-x-hidden p-3 sm:p-5 lg:p-7'}`}>{children}</main>
      </div>
    </div>
  )
}
