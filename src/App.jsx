import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { supabase } from './lib/supabase'
import Login from './components/Login'
import Dashboard from './components/Dashboard'
import InvoiceForm from './components/InvoiceForm'
import InvoiceView from './components/InvoiceView'
import InvoicePublic from './components/InvoicePublic'
import TaxSummary from './components/TaxSummary'
import TaxSettings from './components/TaxSettings'
import TaxRemittances from './components/TaxRemittances'
import Expenses from './components/Expenses'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
      </div>
    )
  }

  return (
    <Router>
      <Routes>
        <Route path="/login" element={!session ? <Login /> : <Navigate to="/" replace />} />
        <Route path="/"                element={session ? <Dashboard />      : <Navigate to="/login" replace />} />
        <Route path="/invoice/new"     element={session ? <InvoiceForm />    : <Navigate to="/login" replace />} />
        <Route path="/invoice/:id"     element={session ? <InvoiceView />    : <Navigate to="/login" replace />} />
        <Route path="/invoice/:id/edit" element={session ? <InvoiceForm />   : <Navigate to="/login" replace />} />
        <Route path="/invoice/public/:token" element={<InvoicePublic />} />
        <Route path="/tax-summary"     element={session ? <TaxSummary session={session} /> : <Navigate to="/login" replace />} />
        <Route path="/tax-settings"    element={session ? <TaxSettings session={session} /> : <Navigate to="/login" replace />} />
        <Route path="/expenses" element={session ? <Expenses session={session} /> : <Navigate to="/login" replace />} />
        <Route path="/tax-remittances" element={session ? <TaxRemittances session={session} /> : <Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  )
}
