import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import Navbar from './Navbar'
import { formatCAD, getTaxBreakdown, todayET } from '../lib/invoiceUtils'
import { fetchTaxSettings, NO_TAX_SETTINGS } from '../lib/taxSettings'
import { AGENCIES, collectedByAgency, remittedByAgency, owingByAgency, remittanceProblem } from '../lib/remittances'

// Simple tax accounting: tax collected on invoices, tax paid to the agencies, and what is still owed.
export default function TaxRemittances({ session }) {
  const [invoices, setInvoices] = useState([])
  const [rows, setRows] = useState([])
  const [settings, setSettings] = useState(NO_TAX_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ brand: 'seniors', agency: 'cra', paid_on: todayET(), amount: '', period_label: '', reference: '', notes: '' })
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    const [inv, rem, st] = await Promise.all([
      supabase.from('invoices').select('brand,province,gst_enabled,subtotal,discount_amount,gst_amount,status'),
      supabase.from('tax_remittances').select('*').order('paid_on', { ascending: false }),
      fetchTaxSettings(),
    ])
    setSettings(st)
    if (inv.error) setError(inv.error.message)
    else if (rem.error) setError(`${rem.error.message} (has the 2026-12-03 migration been run?)`)
    setInvoices(inv.data || [])
    setRows(rem.data || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  // One block when both brands share numbers; one block per brand when they have their own.
  const scopes = settings.shared
    ? [{ id: null, label: 'Both brands' }]
    : [{ id: 'seniors', label: 'AI With Robert, Seniors' }, { id: 'business', label: 'AI With Robert, Business' }]
  const brandLabel = b => (b === 'seniors' ? 'Seniors' : b === 'business' ? 'Business' : '')

  async function add(e) {
    e.preventDefault()
    const problem = remittanceProblem(form)
    if (problem) { setError(problem); return }
    setSaving(true); setError('')
    const { error: err } = await supabase.from('tax_remittances').insert([{
      agency: form.agency, brand: settings.shared ? null : form.brand, paid_on: form.paid_on, amount: parseFloat(form.amount),
      period_label: form.period_label.trim() || null, reference: form.reference.trim() || null, notes: form.notes.trim() || null,
    }])
    setSaving(false)
    if (err) { setError(err.message); return }
    setForm({ ...form, amount: '', period_label: '', reference: '', notes: '' })
    load()
  }

  async function remove(r) {
    if (!window.confirm(`Delete the ${formatCAD(r.amount)} payment to ${AGENCIES[r.agency]?.label} on ${r.paid_on}?`)) return
    const { error: err } = await supabase.from('tax_remittances').delete().eq('id', r.id)
    if (err) setError(err.message); else load()
  }

  const set = k => e => setForm({ ...form, [k]: e.target.value })

  return (
    <>
      <Navbar session={session} />
      <div className="container" style={{ maxWidth: 720, paddingTop: 32, paddingBottom: 64 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--navy)', margin: 0 }}>Tax collected and remitted</h1>
        <p style={{ margin: '4px 0 20px', color: '#64748b', fontSize: 14 }}>
          Tax charged on Sent and Paid invoices, minus the payments you record here. Simple tally only: it does not subtract tax you paid on
          business purchases (input tax credits), so your return may show a smaller amount. Confirm figures with the CRA, Revenu Québec or an accountant.
        </p>
        {error && <p style={{ color: '#b91c1c', fontWeight: 600 }}>{error}</p>}
        {loading ? <div className="spinner" /> : (
          <>
            {scopes.map(sc => {
              const collected = collectedByAgency(invoices, getTaxBreakdown, sc.id)
              const remitted = remittedByAgency(rows, sc.id)
              const owing = owingByAgency(collected, remitted)
              return (
                <div key={sc.label} className="card" style={{ padding: 16, marginBottom: 20 }}>
                  {!settings.shared && <div style={{ fontWeight: 700, marginBottom: 4 }}>{sc.label}</div>}
                  {Object.values(AGENCIES).map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '8px 0', borderTop: a.id === 'rq' ? '1px solid #e2e8f0' : 'none' }}>
                      <strong>{a.label}</strong>
                      <span style={{ fontSize: 14 }}>
                        collected {formatCAD(collected[a.id])} · paid {formatCAD(remitted[a.id])} ·{' '}
                        <strong style={{ color: owing[a.id] > 0 ? '#b45309' : '#15803d' }}>
                          {owing[a.id] >= 0 ? `still owed ${formatCAD(owing[a.id])}` : `overpaid ${formatCAD(-owing[a.id])}`}
                        </strong>
                      </span>
                    </div>
                  ))}
                </div>
              )
            })}

            <form onSubmit={add} className="card" style={{ padding: 16, marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Record a payment</h2>
              {!settings.shared && (
                <div className="form-group">
                  <label className="form-label">For</label>
                  <select className="form-control" value={form.brand} onChange={set('brand')}>
                    <option value="seniors">AI With Robert, Seniors</option>
                    <option value="business">AI With Robert, Business</option>
                  </select>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Paid to</label>
                <select className="form-control" value={form.agency} onChange={set('agency')}>
                  {Object.values(AGENCIES).map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Date paid</label><input type="date" className="form-control" value={form.paid_on} onChange={set('paid_on')} /></div>
              <div className="form-group"><label className="form-label">Amount</label><input className="form-control" inputMode="decimal" value={form.amount} onChange={set('amount')} placeholder="0.00" /></div>
              <div className="form-group"><label className="form-label">Period covered (optional)</label><input className="form-control" value={form.period_label} onChange={set('period_label')} placeholder="Q1 2027" /></div>
              <div className="form-group"><label className="form-label">Confirmation number (optional)</label><input className="form-control" value={form.reference} onChange={set('reference')} /></div>
              <div className="form-group"><label className="form-label">Note (optional)</label><input className="form-control" value={form.notes} onChange={set('notes')} /></div>
              <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save payment'}</button>
            </form>

            <h2 style={{ fontSize: 16 }}>Payments recorded</h2>
            {rows.length === 0 ? <p style={{ color: '#64748b' }}>None yet.</p> : rows.map(r => (
              <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span>
                  <strong>{formatCAD(r.amount)}</strong> to {AGENCIES[r.agency]?.label} · {r.paid_on}
                  {r.brand ? ` · ${brandLabel(r.brand)}` : ''}{r.period_label ? ` · ${r.period_label}` : ''}{r.reference ? ` · ref ${r.reference}` : ''}{r.notes ? ` · ${r.notes}` : ''}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={() => remove(r)}>Delete</button>
              </div>
            ))}
          </>
        )}
      </div>
    </>
  )
}
