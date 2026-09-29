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
  const workspaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isWorkspace) return
    const viewport = window.visualViewport
    const shell = workspaceRef.current
    const bodyOverflow = document.body.style.overflow
    const rootOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    function fitWorkspace() {
      if (!workspaceRef.current || (viewport && viewport.scale !== 1)) return
      workspaceRef.current.style.height = `${viewport?.height ?? window.innerHeight}px`
      workspaceRef.current.style.top = `${viewport?.offsetTop ?? 0}px`
      workspaceRef.current.dataset.keyboardOpen = String(Boolean(viewport && window.innerHeight - viewport.height > 120))
    }
    fitWorkspace()
    viewport?.addEventListener('resize', fitWorkspace)
    viewport?.addEventListener('scroll', fitWorkspace)
    window.addEventListener('resize', fitWorkspace)
    return () => {
      viewport?.removeEventListener('resize', fitWorkspace)
      viewport?.removeEventListener('scroll', fitWorkspace)
      window.removeEventListener('resize', fitWorkspace)
      document.body.style.overflow = bodyOverflow
      document.documentElement.style.overflow = rootOverflow
      shell?.style.removeProperty('height')
      shell?.style.removeProperty('top')
      if (shell) delete shell.dataset.keyboardOpen
    }
  }, [isWorkspace])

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
    <div ref={workspaceRef} className={`flex min-w-0 bg-background text-slate-950 ${isWorkspace ? 'fixed inset-x-0 top-0 h-dvh overflow-hidden' : 'min-h-screen'}`}>
      {menuOpen && <button type="button" className="fixed inset-0 z-30 bg-slate-950/35 md:hidden" aria-label="Close menu overlay" onClick={() => setMenuOpen(false)} />}
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} closeButtonRef={closeButtonRef} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header compact={isWorkspace} onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} menuButtonRef={menuButtonRef} />
        <main className={`min-w-0 flex-1 bg-[radial-gradient(ellipse_at_top_right,_#e0efea_0%,_#f7f6f2_65%)] ${isWorkspace ? 'min-h-0 overflow-hidden p-2 sm:p-3' : 'overflow-x-hidden p-3 sm:p-5 lg:p-7'}`}>{children}</main>
      </div>
    </div>
  )
}
