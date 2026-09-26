import { Link } from 'react-router-dom'

export function PlaceCollectionTabs({ active }: { active: 'explore' | 'saved' }) {
  return <nav aria-label="Places views" className="flex gap-2 border-b border-slate-200">
    <Link to="/explore" aria-current={active === 'explore' ? 'page' : undefined} className={`min-h-11 rounded-t-lg px-4 py-3 text-sm font-semibold ${active === 'explore' ? 'border-b-2 border-teal-700 bg-white text-teal-900' : 'text-slate-600 hover:bg-white hover:text-teal-800'}`}>Explore</Link>
    <Link to="/saved" aria-current={active === 'saved' ? 'page' : undefined} className={`min-h-11 rounded-t-lg px-4 py-3 text-sm font-semibold ${active === 'saved' ? 'border-b-2 border-teal-700 bg-white text-teal-900' : 'text-slate-600 hover:bg-white hover:text-teal-800'}`}>Saved Places</Link>
  </nav>
}
