import { Brand } from './Brand'
import { NavigationIcon } from './NavigationIcon'

const navigationItems = [
  { label: 'Dashboard', icon: 'dashboard', active: true },
  { label: 'Explore', icon: 'explore' },
  { label: 'My Trips', icon: 'trips' },
  { label: 'Saved Places', icon: 'saved', count: 12 },
  { label: 'AI Guide', icon: 'guide' },
] as const

export function Sidebar() {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white" aria-label="Primary navigation">
      <div className="flex h-20 items-center border-b border-slate-100 px-6">
        <Brand />
      </div>

      <nav className="flex flex-1 flex-col px-4 py-6">
        <ul className="space-y-1.5">
          {navigationItems.map((item) => (
            <li key={item.label}>
              <a
                href={item.active ? '/' : `#${item.label.toLowerCase().replaceAll(' ', '-')}`}
                aria-current={item.active ? 'page' : undefined}
                className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition-colors ${item.active ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950'}`}
              >
                <NavigationIcon name={item.icon} />
                <span>{item.label}</span>
                {'count' in item && <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white">{item.count}</span>}
              </a>
            </li>
          ))}
        </ul>

        <a className="mt-auto flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-950" href="#settings">
          <NavigationIcon name="settings" />
          <span>Settings</span>
        </a>
      </nav>

      <div className="mx-4 mb-5 rounded-2xl bg-slate-950 p-4 text-white">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-300">Travel tip</p>
        <p className="mt-2 text-sm leading-5 text-slate-200">Collect places, not just things.</p>
      </div>
    </aside>
  )
}
