import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { loadProfile, saveProfile } from '../services/profile'

export function ProfilePage({ session }: { session: Session }) {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    loadProfile(session, controller.signal)
      .then(data => setName(data.profile?.full_name ?? String(session.user.user_metadata?.full_name ?? '')))
      .catch(error => { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Could not load your profile.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [session.access_token, session.user.user_metadata])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      await saveProfile(session, name.trim())
      setMessage('Profile saved.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your profile.')
    } finally {
      setSaving(false)
    }
  }

  return <main className="min-h-screen bg-[#f4f9fd] p-4 sm:p-8">
    <div className="mx-auto max-w-xl">
      <Link to="/" className="text-sm font-semibold text-teal-700 hover:underline">← Dashboard</Link>
      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">Your profile</h1>
        <p className="mt-2 text-sm text-slate-600">Signed in as {session.user.email}</p>
        {loading ? <p role="status" className="mt-8 text-slate-600">Loading profile…</p> : <form onSubmit={save} className="mt-8 space-y-5">
          <label className="block text-sm font-semibold text-slate-700">Full name<Input className="mt-2 h-11" value={name} onChange={event => setName(event.target.value)} maxLength={120} /></label>
          {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
          <Button disabled={saving} className="bg-[#075b60] text-white hover:bg-[#074a4f]">{saving ? 'Saving…' : 'Save profile'}</Button>
        </form>}
      </div>
    </div>
  </main>
}
