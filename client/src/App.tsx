import './App.css'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Navigate, Route, Routes, useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { AuthPage } from './pages/AuthPage'
import { Dashboard } from './pages/Dashboard'
import { ProfilePage } from './pages/ProfilePage'
import { TripsPage } from './pages/TripsPage'
import { LandingPage } from './pages/LandingPage'
import { PasswordRecoveryPage } from './pages/PasswordRecoveryPage'
import { tripWorkspace } from './lib/presentation'
import { SavedPlacesPage } from './pages/SavedPlacesPage'
import { AiGuidePage } from './pages/AiGuidePage'
import { DashboardLayout } from './layouts/DashboardLayout'
import { supabase } from './lib/supabase'
import { LanguageProvider } from './lib/language'
import { useUiCopy } from './lib/ui-copy'

const ExplorePage = lazy(() => import('./pages/ExplorePage').then(module => ({ default: module.ExplorePage })))

function AppLoading() {
  const text = useUiCopy()
  return <div role="status" className="grid min-h-screen place-items-center text-slate-600">{text('Loading your session…')}</div>
}

function ExploreLoading() {
  const text = useUiCopy()
  return <p role="status" className="p-8 text-slate-600">{text('Loading Explore…')}</p>
}

function LegacyTripRoute() {
  const { tripId } = useParams()
  const [params] = useSearchParams()
  return <Navigate replace to={tripId ? tripWorkspace(tripId, params.get('day') ?? undefined) : '/trips'} />
}

function App() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const previousUserId = useRef<string | null>(null)

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    let active = true
    function acceptSession(nextSession: Session | null) {
      const nextUserId = nextSession?.user.id ?? null
      if (previousUserId.current && previousUserId.current !== nextUserId) queryClient.clear()
      previousUserId.current = nextUserId
      setSession(nextSession)
      setLoading(false)
    }
    supabase.auth.getSession().then(({ data }) => {
      if (active) acceptSession(data.session)
    }).catch(() => { if (active) setLoading(false) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) { acceptSession(nextSession); if (_event === 'PASSWORD_RECOVERY') navigate('/reset-password', { replace: true }) }
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [queryClient, navigate])

  return (
    <LanguageProvider>{loading ? <AppLoading /> : <Routes>
      <Route path="/forgot-password" element={<PasswordRecoveryPage key="request" />} />
      <Route path="/reset-password" element={<PasswordRecoveryPage key="reset" reset session={session} />} />
      <Route path="/login" element={session ? <Navigate to="/" replace /> : <AuthPage key="login" mode="login" />} />
      <Route path="/register" element={session ? <Navigate to="/" replace /> : <AuthPage key="register" mode="register" />} />
      <Route path="/" element={session ? <DashboardLayout><Dashboard session={session} /></DashboardLayout> : <LandingPage />} />
      <Route path="/profile" element={session ? <DashboardLayout><ProfilePage session={session} /></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="/settings" element={session ? <DashboardLayout><ProfilePage session={session} /></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="/trips" element={session ? <DashboardLayout><TripsPage session={session} /></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="/trips/:tripId" element={session ? <LegacyTripRoute /> : <Navigate to="/login" replace />} />
      <Route path="/explore" element={session ? <DashboardLayout><Suspense fallback={<ExploreLoading />}><ExplorePage session={session} /></Suspense></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="/saved" element={session ? <DashboardLayout><SavedPlacesPage session={session} /></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="/ai-guide" element={session ? <DashboardLayout><AiGuidePage session={session} /></DashboardLayout> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to={session ? '/' : '/login'} replace />} />
    </Routes>}</LanguageProvider>
  )
}

export default App
