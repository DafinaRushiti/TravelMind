import { Input } from './ui/input'
import { useUiCopy } from '../lib/ui-copy'
export function DurationInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const text = useUiCopy()
  const total = value === '' ? null : Number(value)
  return <fieldset className="grid grid-cols-2 gap-2"><legend className="mb-1 text-sm font-medium">{text('Visit duration')}</legend>
    <label className="text-sm font-medium">{text('Duration (hours)')}<Input type="number" className="mt-1 bg-white" min="0" max="23" step="1" value={total === null ? '' : Math.floor(total / 60)} onChange={event => onChange(event.target.value === '' && !total ? '' : String(Number(event.target.value) * 60 + (total ?? 0) % 60))} /></label>
    <label className="text-sm font-medium">{text('Duration (minutes)')}<Input type="number" className="mt-1 bg-white" min="0" max="59" step="1" value={total === null ? '' : total % 60} onChange={event => onChange(event.target.value === '' && !total ? '' : String(Math.floor((total ?? 0) / 60) * 60 + Number(event.target.value)))} /></label>
  </fieldset>
}
