import { Brand } from './Brand'
import { NavigationIcon } from './NavigationIcon'
import { Button } from '@/components/ui/button'
import { Link, useLocation } from 'react-router-dom'

const navigationItems = [
  { label: 'Dashboard', icon: 'dashboard', path: '/' },
  { label: 'Explore', icon: 'explore', path: '/explore' },
  { label: 'My Trips', icon: 'trips', path: '/trips' },
  { label: 'Saved Places', icon: 'saved', path: '/saved' },
  { label: 'AI Guide', icon: 'guide' },
] as const

interface SidebarProps { open: boolean; onClose: () => void }

export function Sidebar({ open, onClose }: SidebarProps) {
  const location = useLocation()
  return (
    <aside id="app-sidebar" className={`fixed inset-y-0 left-0 z-40 isolate flex w-60 shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white shadow-xl transition-transform md:sticky md:top-0 md:bottom-auto md:z-auto md:h-screen md:self-start md:translate-x-0 md:visible md:shadow-none ${open ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
      <img src="/images/sidebar-contours.svg" alt="" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-12 z-0 w-full select-none" />
      <div className="relative z-10 flex h-20 items-center justify-between border-b border-slate-100 px-5">
        <Brand />
        <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close menu" className="text-slate-600 md:hidden">×</Button>
      </div>

      <nav className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6" aria-label="Primary navigation">
        <ul className="space-y-1.5">
          {navigationItems.map((item) => (
            <li key={item.label}>
              {'path' in item ? <Link to={item.path} onClick={onClose} aria-current={location.pathname === item.path ? 'page' : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold ${location.pathname === item.path ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-50'}`}><NavigationIcon name={item.icon} /><span>{item.label}</span></Link> :
                <span className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-500" aria-label={`${item.label} coming later`}><NavigationIcon name={item.icon} /><span>{item.label}</span>{'count' in item && <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">Sample</span>}</span>}
            </li>
          ))}
        </ul>

        <span className="mt-auto flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-500" aria-label="Settings coming later">
          <NavigationIcon name="settings" />
          <span>Settings</span>
        </span>
      </nav>

      <div className="relative z-10 mx-4 mb-5 rounded-2xl bg-slate-950 p-4 text-white">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-300">Travel tip</p>
        <p className="mt-2 text-sm leading-5 text-slate-200">Collect places, not just things.</p>
      </div>
    </aside>
  )
}
