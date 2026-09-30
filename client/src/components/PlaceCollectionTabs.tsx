import { Link } from 'react-router-dom'
import { useUiCopy } from '../lib/ui-copy'

export function PlaceCollectionTabs({ active }: { active: 'explore' | 'saved' }) {
  const text = useUiCopy()
  return <nav aria-label={text("Places views")} className="flex gap-2 border-b border-slate-200">
    <Link to="/explore" aria-current={active === 'explore' ? 'page' : undefined} className={`min-h-11 rounded-t-lg px-4 py-3 text-sm font-semibold ${active === 'explore' ? 'border-b-2 border-teal-700 bg-white text-teal-900' : 'text-slate-600 hover:bg-white hover:text-teal-800'}`}>{text('Explore')}</Link>
    <Link to="/saved" aria-current={active === 'saved' ? 'page' : undefined} className={`min-h-11 rounded-t-lg px-4 py-3 text-sm font-semibold ${active === 'saved' ? 'border-b-2 border-teal-700 bg-white text-teal-900' : 'text-slate-600 hover:bg-white hover:text-teal-800'}`}>{text('Saved Places')}</Link>
  </nav>
}
