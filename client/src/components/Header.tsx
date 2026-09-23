export function Header() {
  return (
    <header className="flex h-20 shrink-0 items-center gap-6 border-b border-slate-200 bg-white px-7">
      <label className="relative block w-full max-w-xl">
        <span className="sr-only">Search destinations, places, and activities</span>
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input type="search" placeholder="Search destinations, places, activities..." className="h-11 w-full rounded-full border border-slate-200 bg-slate-50 pl-12 pr-4 text-sm text-slate-800 outline-none transition focus:border-teal-400 focus:bg-white focus:ring-4 focus:ring-teal-50" />
      </label>

      <div className="ml-auto flex items-center gap-5">
        <p className="hidden text-right text-xs leading-5 text-slate-500 xl:block">
          Good travels
          <span className="block font-semibold text-slate-700">make a happier you.</span>
        </p>

        <button type="button" className="grid size-10 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Notifications">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7M10 19h4" />
          </svg>
        </button>

        <div className="h-9 w-px bg-slate-200" aria-hidden="true" />

        <button type="button" className="flex items-center gap-3 rounded-xl p-1.5 pr-2 text-left hover:bg-slate-50" aria-label="Open profile menu">
          <span className="grid size-10 place-items-center rounded-full bg-gradient-to-br from-teal-100 to-sky-100 text-sm font-bold text-teal-900">AJ</span>
          <span className="hidden sm:block">
            <span className="block text-sm font-bold text-slate-900">Alex Johnson</span>
            <span className="block text-xs text-slate-500">Traveler</span>
          </span>
          <svg viewBox="0 0 20 20" className="hidden size-4 text-slate-400 sm:block" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m6 8 4 4 4-4" />
          </svg>
        </button>
      </div>
    </header>
  )
}
