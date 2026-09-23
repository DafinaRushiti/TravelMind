import { useEffect, useState, type ReactNode } from 'react'
import { Header } from '../components/Header'
import { Sidebar } from '../components/Sidebar'

interface DashboardLayoutProps {
  children: ReactNode
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  return (
    <div className="flex min-h-screen min-w-0 bg-slate-100 text-slate-950">
      {menuOpen && <button type="button" className="fixed inset-0 z-30 bg-slate-950/35 md:hidden" aria-label="Close menu overlay" onClick={() => setMenuOpen(false)} />}
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
        <main className="min-w-0 flex-1 overflow-x-hidden bg-[#f4f9fd] p-3 sm:p-5 lg:p-7">{children}</main>
      </div>
    </div>
  )
}
