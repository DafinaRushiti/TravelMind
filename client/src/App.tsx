import './App.css'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthPage } from './components/AuthPage'
import { Dashboard } from './components/Dashboard'
import { ProfilePage } from './components/ProfilePage'
import { DashboardLayout } from './layouts/DashboardLayout'
import { supabase } from './lib/supabase'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) { setSession(data.session); setLoading(false) }
    }).catch(() => { if (active) setLoading(false) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) { setSession(nextSession); setLoading(false) }
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  if (loading) return <div role="status" className="grid min-h-screen place-items-center text-slate-600">Loading your session…</div>

  return (
    <Routes>
      <Route path="/login" element={session ? <Navigate to="/" replace /> : <AuthPage mode="login" />} />
      <Route path="/register" element={session ? <Navigate to="/" replace /> : <AuthPage mode="register" />} />
      <Route path="/" element={session ? <DashboardLayout><Dashboard /></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="/profile" element={session ? <ProfilePage session={session} /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to={session ? '/' : '/login'} replace />} />
    </Routes>
  )
}

export default App
