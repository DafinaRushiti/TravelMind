import './App.css'
import { DashboardLayout } from './layouts/DashboardLayout'

function App() {
  return (
    <DashboardLayout>
      <section className="mx-auto min-h-[calc(100vh-8.5rem)] max-w-[1440px] rounded-3xl border border-dashed border-slate-300 bg-white/70 p-8" aria-labelledby="dashboard-heading">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-700">Dashboard</p>
        <h1 id="dashboard-heading" className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Your travel workspace</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
          Destination, map, recommendations, trip planning, and AI guide sections will be added in the next dashboard tasks.
        </p>
      </section>
    </DashboardLayout>
  )
}

export default App
