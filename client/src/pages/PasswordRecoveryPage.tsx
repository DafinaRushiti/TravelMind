import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { Brand } from '../components/Brand'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { PasswordInput } from '../components/PasswordInput'
import { supabase } from '../lib/supabase'
import { useUiCopy } from '../lib/ui-copy'

export function PasswordRecoveryPage({ reset = false, session }: { reset?: boolean; session?: Session | null }) {
  const text = useUiCopy()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) { setError(text('Account recovery is unavailable right now. Please try later.')); return }
    setBusy(true); setError('')
    try {
      const result = reset ? await supabase.auth.updateUser({ password }) : await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
      if (result.error) throw result.error
      setDone(true); setPassword('')
    } catch (cause) { setError(text(cause instanceof Error ? cause.message : 'Could not complete this request. Please try again.')) }
    finally { setBusy(false) }
  }
  return <main className="min-h-screen bg-background p-5 sm:p-10"><Brand /><section className="mx-auto mt-16 max-w-md rounded-3xl border border-border bg-white p-6 sm:p-8"><h1 className="text-3xl font-bold text-slate-950">{text(reset ? 'Choose a new password' : 'Forgot your password?')}</h1><p className="mt-3 text-sm leading-relaxed text-slate-600">{text(reset ? 'Use at least 12 characters for your new password.' : 'We’ll send you a link to get back into your account.')}</p>{done ? <div role="status" className="mt-6 space-y-4"><p className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{text(reset ? 'Your password has been updated.' : 'If an account uses this email, you’ll receive a reset link. Check your inbox and spam folder.')}</p><Link className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline" to={reset ? '/' : '/login'}>{text(reset ? 'Continue to TravelMind' : 'Back to sign in')}</Link></div> : reset && !session ? <div className="mt-6"><p role="alert" className="text-sm text-slate-700">{text('This link is missing or has expired. Request a new reset email.')}</p><Link className="mt-4 inline-flex min-h-11 items-center font-semibold text-teal-800 underline" to="/forgot-password">{text('Request another link')}</Link></div> : <form onSubmit={submit} className="mt-6 space-y-5">{reset ? <div><label htmlFor="password" className="text-sm font-semibold">{text('New password')}</label><PasswordInput value={password} onChange={setPassword} newPassword /></div> : <label className="block text-sm font-semibold">{text('Email address')}<Input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} className="mt-2 h-12" /></label>}{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<Button className="min-h-12 w-full" disabled={busy}>{text(busy ? 'Please wait…' : reset ? 'Update password' : 'Send reset link')}</Button><Link to="/login" className="block text-center text-sm font-semibold text-teal-800">{text('Back to sign in')}</Link></form>}</section></main>
}
