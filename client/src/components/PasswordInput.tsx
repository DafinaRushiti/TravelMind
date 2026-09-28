import { useState } from 'react'
import { Input } from './ui/input'

export function PasswordInput({ id = 'password', value, onChange, newPassword = false }: { id?: string; value: string; onChange: (value: string) => void; newPassword?: boolean }) {
  const [visible, setVisible] = useState(false)
  return <div className="relative mt-2"><Input id={id} type={visible ? 'text' : 'password'} autoComplete={newPassword ? 'new-password' : 'current-password'} minLength={newPassword ? 12 : undefined} value={value} onChange={event => onChange(event.target.value)} required className="h-12 bg-white pr-20" /><button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(current => !current)} className="absolute inset-y-0 right-1 px-3 text-sm font-semibold text-teal-800">{visible ? 'Hide' : 'Show'}</button></div>
}
