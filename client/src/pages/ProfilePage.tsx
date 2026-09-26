import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { loadProfile, saveProfile } from '../services/profile'

export function ProfilePage({ session }: { session: Session }) {
  const [name, setName] = useState('')
  const [savedName, setSavedName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(false)
    setMessage('')
    loadProfile(session, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return
        const fullName = data.profile?.full_name ?? String(session.user.user_metadata?.full_name ?? '')
        setName(fullName)
        setSavedName(fullName)
      })
      .catch(() => { if (!controller.signal.aborted) { setLoadError(true); setMessage('Your profile could not be loaded. Please try again.') } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [session.access_token, session.user.user_metadata, attempt])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setSaveError(false)
    setMessage('')
    try {
      await saveProfile(session, name.trim())
      setSavedName(name.trim())
      setName(name.trim())
      setMessage('Profile saved.')
    } catch {
      setSaveError(true)
      setMessage('Your changes could not be saved. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const initials = savedName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'T'
  const changed = name.trim() !== savedName

  return <div className="mx-auto max-w-5xl space-y-6">
    <header><p className="text-xs font-bold uppercase tracking-widest text-teal-800">Make it yours</p><h1 className="mt-2 text-3xl font-bold text-slate-950">Settings</h1><p className="mt-2 text-slate-600">Your profile and the way you plan with TravelMind.</p></header>
    <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-label="Account summary">
        <div aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-2xl bg-teal-100 text-xl font-bold text-teal-900">{initials}</div>
        <h2 className="mt-4 break-words text-xl font-bold text-slate-950">{loading ? 'Your profile' : savedName || 'Traveler'}</h2>
        <p className="mt-1 break-all text-sm text-slate-600">{session.user.email}</p>
        <div className="mt-6 border-t border-slate-100 pt-4"><span className="rounded-lg bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900">Profile & account</span></div>
      </aside>
      <div className="min-w-0 space-y-5">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="profile-title">
          <div className="border-b border-slate-100 p-5 sm:p-6"><h2 id="profile-title" className="text-xl font-bold text-slate-950">Personal details</h2><p className="mt-1 text-sm text-slate-600">Choose how your name appears in TravelMind.</p></div>
          {loading ? <p role="status" className="p-6 text-slate-600">Loading profile…</p> : loadError ? <div className="space-y-4 p-6"><p role="alert" className="text-sm text-red-700">{message}</p><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Try again</Button></div> : <form onSubmit={save}>
            <div className="space-y-5 p-5 sm:p-6">
              <label className="block text-sm font-semibold text-slate-700">Full name<Input autoComplete="name" className="mt-2 h-12" value={name} disabled={saving} onChange={event => { setName(event.target.value); setMessage('') }} maxLength={120} /></label>
              <div><p className="text-sm font-semibold text-slate-700">Email address</p><p className="mt-2 break-all rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{session.user.email}</p><p className="mt-2 text-xs text-slate-500">This is the email you use to sign in.</p></div>
              {message && <p role={saveError ? 'alert' : 'status'} className={`rounded-xl p-3 text-sm ${saveError ? 'bg-red-50 text-red-700' : 'bg-teal-50 text-teal-900'}`}>{message}</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:px-6"><p className="text-xs text-slate-500">{changed ? 'You have unsaved changes.' : 'Your profile is up to date.'}</p><Button disabled={saving || !changed} className="min-h-11 bg-[#075b60] text-white hover:bg-[#074a4f]">{saving ? 'Saving…' : 'Save profile'}</Button></div>
          </form>}
        </section>
        <section className="rounded-2xl border border-teal-100 bg-teal-50/60 p-5 sm:p-6" aria-labelledby="planning-settings-title"><h2 id="planning-settings-title" className="font-bold text-slate-950">Plan your way</h2><p className="mt-2 text-sm leading-relaxed text-slate-600">Tell your guide your interests, food preferences, and walking pace for each trip. Choose “Plan for me” or “Choose with me” in the conversation.</p><Link to="/ai-guide" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-semibold text-teal-900 ring-1 ring-teal-200 hover:bg-teal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700">Plan with AI →</Link></section>
      </div>
    </div>
  </div>
}
