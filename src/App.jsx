import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { supabase } from './lib/supabase'
import Login from './components/Login'
import AccessGate from './components/AccessGate'
import Dashboard from './components/Dashboard'
import InvoiceForm from './components/InvoiceForm'
import InvoiceView from './components/InvoiceView'
import InvoicePublic from './components/InvoicePublic'
import TaxSummary from './components/TaxSummary'
import TaxSettings from './components/TaxSettings'
import Profiles from './components/Profiles'
import Clients from './components/Clients'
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
        <Route path="/"                element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><Dashboard /></AccessGate>      : <Navigate to="/login" replace />} />
        <Route path="/invoice/new"     element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><InvoiceForm /></AccessGate>    : <Navigate to="/login" replace />} />
        <Route path="/invoice/:id"     element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><InvoiceView /></AccessGate>    : <Navigate to="/login" replace />} />
        <Route path="/invoice/:id/edit" element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><InvoiceForm /></AccessGate>   : <Navigate to="/login" replace />} />
        <Route path="/invoice/public/:token" element={<InvoicePublic />} />
        <Route path="/tax-summary"     element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><TaxSummary session={session} /></AccessGate> : <Navigate to="/login" replace />} />
        <Route path="/tax-settings"    element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><TaxSettings session={session} /></AccessGate> : <Navigate to="/login" replace />} />
        <Route path="/profiles"        element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><Profiles session={session} /></AccessGate> : <Navigate to="/login" replace />} />
        <Route path="/clients"         element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><Clients session={session} /></AccessGate> : <Navigate to="/login" replace />} />
        <Route path="/expenses" element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><Expenses session={session} /></AccessGate> : <Navigate to="/login" replace />} />
        <Route path="/tax-remittances" element={session ? <AccessGate session={session} app="invoicing" title="Invoicing"><TaxRemittances session={session} /></AccessGate> : <Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  )
}
