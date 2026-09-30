import { Link } from 'react-router-dom'
import { useUiCopy } from '../lib/ui-copy'

export function Brand() {
  const text = useUiCopy()
  return (
    <Link className="flex items-center gap-3" to="/" aria-label={text("TravelMind home")}>
      <span className="grid size-10 place-items-center rounded-xl bg-teal-500 text-white shadow-sm shadow-teal-200" aria-hidden="true">
        <svg viewBox="0 0 32 32" className="size-7" fill="none">
          <path d="M5 22.5 12.2 9l4.2 7.4L20.1 10 27 22.5" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m13 22.5 3.3-6.1 3.5 6.1" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity=".75" />
        </svg>
      </span>
      <span>
        <span className="block text-lg font-bold tracking-tight text-slate-950">TravelMind</span>
        <span className="block text-[10px] font-medium text-slate-500">{text('Plan smarter. Travel better.')}</span>
      </span>
    </Link>
  )
}
