import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { PasswordInput } from '../components/PasswordInput'
import { supabase } from '../lib/supabase'
import { useUiCopy } from '../lib/ui-copy'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const text = useUiCopy()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [resent, setResent] = useState(false)
  const registering = mode === 'register'

  useEffect(() => {
    const callback = new URLSearchParams(window.location.hash.slice(1))
    if (!callback.has('error')) return
    setError(text('Google sign-in was not completed. Please try again or sign in with email.'))
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }, [])

  async function signInWithGoogle() {
    if (busy) return
    setError('')
    if (!supabase) {
      setError(text('Supabase is not configured. Check the client environment variables.'))
      return
    }
    setBusy(true)
    try {
      const result = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/login` },
      })
      if (result.error) throw result.error
      // Supabase redirects to Google; App accepts the returned session.
    } catch {
      setError(text('Could not start Google sign-in. Please try again or sign in with email.'))
      setBusy(false)
    }
  }

  function connectionFailure(cause: unknown) {
    return cause instanceof Error && (cause.name === 'AuthRetryableFetchError' || /^(failed to fetch|network request failed|load failed|networkerror when attempting to fetch resource\.?|network error)$/i.test(cause.message))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!supabase) {
      setError(text('Supabase is not configured. Check the client environment variables.'))
      return
    }
    setBusy(true)
    try {
      if (registering) {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/login` },
        })
        if (authError) throw authError
        if (data.session) navigate('/', { replace: true })
        else setConfirmation(true)
      } else {
        async function signInOnce() {
          const { error: authError } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
          if (authError) throw authError
        }
        try { await signInOnce() }
        catch (cause) {
          if (!connectionFailure(cause)) throw cause
          await new Promise(resolve => window.setTimeout(resolve, 500))
          await signInOnce()
        }
        navigate('/', { replace: true })
      }
    } catch (cause) {
      setError(text(connectionFailure(cause) ? 'Could not reach the sign-in service. Check your connection and try again. Your email and password are still here.' : cause instanceof Error ? cause.message : 'Authentication failed. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-screen bg-[#f6fbfb] lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-[#073f48] lg:block">
        <img src="/images/barcelona-auth.png" alt={text("Barcelona travel inspiration")} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#062e36]/90 via-transparent to-transparent" />
        <div className="absolute bottom-12 left-12 max-w-md text-white">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[.2em] text-cyan-100">TravelMind</p>
          <p className="text-4xl font-semibold leading-tight">{text("Your next journey starts here.")}</p>
          <p className="mt-4 text-lg text-white/85">{text("Dream, plan, and explore with a little more confidence.")}</p>
        </div>
      </aside>
      <section className="flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:px-16">
        <Brand />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <p className="mb-3 text-xs font-bold uppercase tracking-[.2em] text-teal-700">{text(registering ? 'Join TravelMind' : 'Welcome back')}</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{text(registering ? 'Create your account' : 'Sign in to your account')}</h1>
          <p className="mt-3 text-slate-600">{text(registering ? 'Start planning memorable trips in one place.' : 'Continue planning your next adventure.')}</p>
          {confirmation ? (
            <div role="status" className="mt-8 rounded-xl border border-teal-200 bg-teal-50 p-5 text-teal-900">{text('Check your email to confirm your account, then sign in.')} <Link className="font-semibold underline" to="/login">{text('Go to sign in')}</Link><Button type="button" variant="outline" className="mt-4" disabled={busy || resent} onClick={async () => {
              if (!supabase) return
              setBusy(true); setError('')
              try { const result = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: window.location.origin + '/login' } }); if (result.error) throw result.error; setResent(true) }
              catch (cause) { setError(text(cause instanceof Error ? cause.message : 'Could not resend the email. Try again.')) }
              finally { setBusy(false) }
            }}>{text(resent ? 'Confirmation email sent' : busy ? 'Sending…' : 'Resend confirmation')}</Button>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}</div>
          ) : (
            <form onSubmit={submit} className="mt-8 space-y-5">
              <Button type="button" variant="outline" className="h-12 w-full rounded-xl bg-white" disabled={busy} onClick={signInWithGoogle}>{text('Continue with Google')}</Button>
              <div className="flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-slate-200" />{text('or continue with email')}<span className="h-px flex-1 bg-slate-200" /></div>
              {registering && <label className="block text-sm font-semibold text-slate-700">{text('Full name')}<Input className="mt-2 h-12 bg-white" value={name} onChange={event => setName(event.target.value)} autoComplete="name" required /></label>}
              <label className="block text-sm font-semibold text-slate-700">{text('Email address')}<Input className="mt-2 h-12 bg-white" type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required /></label>
              <div><label htmlFor="password" className="block text-sm font-semibold text-slate-700">{text('Password')}</label><PasswordInput value={password} onChange={setPassword} newPassword={registering} /></div>
              {!registering && <Link to="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800">{text('Forgot password?')}</Link>}
              {registering && <p className="text-xs text-slate-500">{text('Use at least 12 characters.')}</p>}
              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <Button className="h-12 w-full rounded-xl bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={busy}>{text(busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in')}</Button>
            </form>
          )}
          <p className="mt-7 text-center text-sm text-slate-600">{text(registering ? 'Already have an account?' : 'New to TravelMind?')} <Link className="font-semibold text-teal-700 hover:underline" to={registering ? '/login' : '/register'}>{text(registering ? 'Sign in' : 'Create an account')}</Link></p>
        </div>
      </section>
    </main>
  )
}
