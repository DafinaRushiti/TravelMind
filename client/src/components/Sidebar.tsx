import { Brand } from './Brand'
import { NavigationIcon } from './NavigationIcon'
import { Button } from '@/components/ui/button'
import { Link, useLocation } from 'react-router-dom'
import type { RefObject } from 'react'
import { useLanguage, type TranslationKey } from '../lib/language'

const navigationItems: { label: TranslationKey; icon: 'dashboard' | 'guide' | 'trips' | 'explore' | 'settings'; path: string }[] = [
  { label: 'home', icon: 'dashboard', path: '/' },
  { label: 'planWithAi', icon: 'guide', path: '/ai-guide' },
  { label: 'myTrips', icon: 'trips', path: '/trips' },
  { label: 'explore', icon: 'explore', path: '/explore' },
  { label: 'settings', icon: 'settings', path: '/settings' },
] as const

interface SidebarProps { open: boolean; onClose: () => void; closeButtonRef?: RefObject<HTMLButtonElement> }

export function Sidebar({ open, onClose, closeButtonRef }: SidebarProps) {
  const { t } = useLanguage()
  const location = useLocation()
  const activePath = location.pathname === '/saved' ? '/explore' : location.pathname === '/profile' ? '/settings' : location.pathname.startsWith('/trips/') ? '/trips' : location.pathname
  return (
    <aside id="app-sidebar" aria-label="App navigation sidebar" className={`fixed inset-y-0 left-0 z-40 isolate flex w-60 shrink-0 flex-col overflow-hidden border-r border-teal-200/70 bg-gradient-to-b from-[#eaf2ef] to-[#d9e8e2] shadow-xl transition-transform md:sticky md:top-0 md:bottom-auto md:z-auto md:h-screen md:self-start md:translate-x-0 md:visible md:shadow-none ${open ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
      <img src="/images/sidebar-contours.svg" alt="" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-12 z-0 w-full select-none" />
      <div className="relative z-10 flex h-20 items-center justify-between border-b border-slate-100 px-5">
        <Brand />
        <Button ref={closeButtonRef} type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close menu" className="text-slate-600 md:hidden">×</Button>
      </div>

      <nav className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6" aria-label={t('navigation')}>
        <ul className="space-y-1.5">
          {navigationItems.map((item) => (
            <li key={item.label}>
              <Link to={item.path} onClick={onClose} aria-current={activePath === item.path ? 'page' : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold ${activePath === item.path ? 'bg-[#075b60] text-white shadow-sm' : 'text-slate-700 hover:bg-white/60'}`}><NavigationIcon name={item.icon} /><span>{t(item.label)}</span></Link>
            </li>
          ))}
        </ul>

      </nav>
    </aside>
  )
}
