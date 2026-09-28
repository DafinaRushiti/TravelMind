import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { loadProfile, saveProfile } from '../services/profile'
import { LanguageSelect } from '../components/LanguageSelect'
import { useLanguage } from '../lib/language'

export function ProfilePage({ session }: { session: Session }) {
  const { t } = useLanguage()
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
      .catch(() => { if (!controller.signal.aborted) { setLoadError(true); setMessage('') } })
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
      setMessage(t('profileSaved'))
    } catch {
      setSaveError(true)
      setMessage(t('profileSaveError'))
    } finally {
      setSaving(false)
    }
  }

  const initials = savedName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'T'
  const changed = name.trim() !== savedName

  return <div className="mx-auto max-w-3xl space-y-6">
    <header><p className="text-xs font-bold uppercase tracking-widest text-teal-800">{t('makeItYours')}</p><h1 className="mt-2 text-3xl font-bold text-slate-950">{t('settings')}</h1><p className="mt-2 text-slate-600">{t('settingsIntro')}</p></header>
    <div className="grid items-start gap-5 md:grid-cols-[13rem_minmax(0,1fr)]">
      <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-label={t('accountSummary')}>
        <div aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-2xl bg-teal-100 text-xl font-bold text-teal-900">{initials}</div>
        <h2 className="mt-4 break-words text-xl font-bold text-slate-950">{loading ? t('yourProfile') : savedName || t('traveler')}</h2>
        <p className="mt-1 break-all text-sm text-slate-600">{session.user.email}</p>
        <div className="mt-6 border-t border-slate-100 pt-4"><span className="rounded-lg bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900">{t('profileAccount')}</span></div>
      </aside>
      <div className="min-w-0 space-y-5">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="profile-title">
          <div className="border-b border-slate-100 p-5 sm:p-6"><h2 id="profile-title" className="text-xl font-bold text-slate-950">{t('personalDetails')}</h2><p className="mt-1 text-sm text-slate-600">{t('nameIntro')}</p></div>
          {loading ? <p role="status" className="p-6 text-slate-600">{t('loadingProfile')}</p> : loadError ? <div className="space-y-4 p-6"><p role="alert" className="text-sm text-red-700">{t('profileLoadError')}</p><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>{t('tryAgain')}</Button></div> : <form onSubmit={save}>
            <div className="space-y-5 p-5 sm:p-6">
              <label className="block text-sm font-semibold text-slate-700">{t('fullName')}<Input autoComplete="name" className="mt-2 h-12" value={name} disabled={saving} onChange={event => { setName(event.target.value); setMessage('') }} maxLength={120} /></label>
              <div><p className="text-sm font-semibold text-slate-700">{t('emailAddress')}</p><p className="mt-2 break-all rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{session.user.email}</p><p className="mt-2 text-xs text-slate-500">{t('signInEmail')}</p></div>
              {message && <p role={saveError ? 'alert' : 'status'} className={`rounded-xl p-3 text-sm ${saveError ? 'bg-red-50 text-red-700' : 'bg-teal-50 text-teal-900'}`}>{message}</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:px-6"><p className="text-xs text-slate-500">{changed ? t('unsavedChanges') : t('profileCurrent')}</p><Button disabled={saving || !changed} className="min-h-11 bg-[#075b60] text-white hover:bg-[#074a4f]">{saving ? t('saving') : t('saveProfile')}</Button></div>
          </form>}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-950">{t('language')}</h2><p className="mt-2 text-sm text-slate-600">{t('languageIntro')}</p><div className="mt-4"><LanguageSelect /></div></section>
        <section className="rounded-2xl border border-border bg-white p-5"><h2 className="font-bold text-slate-950">{t('accountSecurity')}</h2><p className="mt-2 text-sm text-slate-600">{t('resetIntro')}</p><Link to="/forgot-password" className="mt-3 inline-flex min-h-11 items-center font-semibold text-teal-800 underline">{t('resetPassword')}</Link></section>
      </div>
    </div>
  </div>
}
