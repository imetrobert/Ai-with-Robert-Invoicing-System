// Clients: their own rates, phone calls logged against them, and what they have saved.
// Names, emails and prices are typed here and stored privately in the database. None of it is in the code.
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Navbar from './Navbar'
import { SERVICES, BUSINESS_SERVICES } from '../lib/services'
import { phoneAmount } from '../lib/phoneSupport'
import { formatCAD, todayET } from '../lib/invoiceUtils'
import {
  fetchClients, catalogRate, phoneRatesFor, hasAllowance, allowanceLeft, isExpired, unbilledTally,
  tallyPrompt, clientSavingsToDate, customKey, isCustomKey, customName, PHONE_FIRST_KEY, PHONE_SECOND_KEY, PHONE_NEXT_KEY,
} from '../lib/clients'

const SERVICE_OPTIONS = [
  { id: PHONE_FIRST_KEY, label: 'Phone: first 15 minutes' },
  { id: PHONE_SECOND_KEY, label: 'Phone: second 15 minutes' },
  { id: PHONE_NEXT_KEY, label: 'Phone: each further 15 minutes' },
  { id: 'custom', label: 'Custom Service (by its name on the invoice)' },
  ...[...SERVICES, ...BUSINESS_SERVICES].filter(s => s.id !== 'custom').map(s => ({ id: s.id, label: s.name })),
]
// A custom service is stored by its name, so the row reads as the name Rob types on the invoice.
const serviceLabel = key => isCustomKey(key) ? customName(key) : (SERVICE_OPTIONS.find(o => o.id === key)?.label || key)

const NEW_CLIENT = { name: '', email: '', alt_emails: '', company: '', phone_tally_threshold_minutes: '', month_end_invoicing: false }
const newRate = clientId => ({ client_id: clientId, service_key: PHONE_FIRST_KEY, standard_rate: catalogRate(PHONE_FIRST_KEY), client_rate: '', allowance_quantity: '', package_started_on: '', ends_on: '', active: true })

function Field({ label, value, onChange, type = 'text', ...rest }) {
  return (
    <div className="form-group">
      <label className="form-label">{label}
        <input className="form-control" type={type} value={value ?? ''} onChange={e => onChange(e.target.value)} autoComplete="off" style={{ marginTop: 4 }} {...rest} />
      </label>
    </div>
  )
}

function Check({ label, checked, onChange }) {
  return (
    <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 600, marginBottom: 14 }}>
      <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

export default function Clients({ session }) {
  const [book, setBook] = useState(null)
  const [edit, setEdit] = useState(null)   // { kind: 'client' | 'rate' | 'call', row, client }
  const [msg, setMsg] = useState({ text: '', ok: true })
  const [saving, setSaving] = useState(false)

  const load = async () => setBook(await fetchClients())
  useEffect(() => { load() }, [])

  const set = key => value => setEdit(prev => ({ ...prev, row: { ...prev.row, [key]: value } }))
  const open = (kind, row, client) => { setMsg({ text: '', ok: true }); setEdit({ kind, row: { ...row }, client }); window.scrollTo(0, 0) }
  const fail = text => { setSaving(false); setMsg({ text, ok: false }) }

  async function done(error, text) {
    if (error) {
      fail(/clients_email_key/.test(error.message) ? 'Another client already uses that email address.'
        : /client_rates_key/.test(error.message) ? 'This client already has a rate for that service. Edit that one instead.'
        : error.message)
      return
    }
    await load()
    setSaving(false); setEdit(null); setMsg({ text, ok: true })
  }

  const write = (table, row, id) => id ? supabase.from(table).update(row).eq('id', id) : supabase.from(table).insert([row])

  async function submit(e) {
    e.preventDefault()
    const { kind, row, client } = edit
    setSaving(true)
    if (kind === 'client') {
      const name = row.name.trim(), email = row.email.trim().toLowerCase()
      if (!name || !email) return fail('Name and email are required.')
      const threshold = parseInt(row.phone_tally_threshold_minutes, 10)
      const { error } = await write('clients', {
        name, email, company: (row.company || '').trim() || null,
        alt_emails: String(row.alt_emails || '').toLowerCase().split(/[\s,;]+/).filter(Boolean),
        phone_tally_threshold_minutes: threshold > 0 ? threshold : null,
        month_end_invoicing: !!row.month_end_invoicing,
        updated_at: new Date().toISOString(),
      }, row.id)
      return done(error, 'Client saved.')
    }
    if (kind === 'rate') {
      const standard = parseFloat(row.standard_rate), price = parseFloat(row.client_rate)
      const custom = row.service_key === 'custom' || isCustomKey(row.service_key)
      const serviceKey = custom ? customKey(isCustomKey(row.service_key) ? customName(row.service_key) : row.custom_name) : row.service_key
      if (custom && !customName(serviceKey).trim()) return fail('Type the custom service name exactly as it appears on the invoice.')
      if (!(standard >= 0) || !(price >= 0)) return fail('Enter the standard rate and the client rate.')
      const { error } = await write('client_rates', {
        client_id: row.client_id, service_key: serviceKey, standard_rate: standard, client_rate: price,
        allowance_quantity: row.allowance_quantity === '' || row.allowance_quantity === null ? null : parseFloat(row.allowance_quantity),
        package_started_on: row.package_started_on || null, ends_on: row.ends_on || null, active: !!row.active,
        updated_at: new Date().toISOString(),
      }, row.id)
      return done(error, 'Rate saved.')
    }
    const minutes = parseInt(row.minutes, 10)
    if (!(minutes > 0) || !row.call_date) return fail('Enter the date and the minutes.')
    const rates = phoneRatesFor(client, book.invoices, row.call_date)
    const first_rate = rates.first ?? catalogRate(PHONE_FIRST_KEY), next_rate = rates.next ?? catalogRate(PHONE_NEXT_KEY)
    const second_rate = rates.second ?? null
    const { error } = await supabase.from('phone_calls').insert([{
      client_id: client.id, call_date: row.call_date, minutes, first_rate, next_rate, second_rate,
      amount: phoneAmount(minutes, rates), note: (row.note || '').trim() || null,
    }])
    const tally = unbilledTally(client)
    return done(error, `Call logged: ${formatCAD(phoneAmount(minutes, rates))}. Not yet billed for ${client.name}: ${tally.minutes + minutes} min, ${formatCAD(tally.amount + phoneAmount(minutes, rates))}.`)
  }

  async function removeCall(call) {
    if (!window.confirm(`Remove the ${call.minutes} minute call of ${call.call_date}?`)) return
    const { error } = await supabase.from('phone_calls').delete().eq('id', call.id).is('invoice_id', null)
    done(error, 'Call removed.')
  }

  const row = edit?.row
  const saveButtons = label => (
    <div style={{ display: 'flex', gap: 8 }}>
      <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={saving}>{saving ? 'Saving…' : label}</button>
      <button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
    </div>
  )

  return (
    <div className="app-layout">
      <Navbar session={session} />
      <div className="main-content">
        <div className="page-header">
          <h1>Clients</h1>
          <Link to="/" className="btn btn-ghost btn-sm">Back</Link>
        </div>

        {msg.text && <div className={`alert ${msg.ok ? 'alert-success' : 'alert-error'}`}>{msg.text}</div>}
        {!book && <div className="spinner" />}
        {book && !book.available && <div className="alert alert-warning">{book.error ? 'Could not load clients: ' + book.error : 'The client tables are not in the database yet. Run the database step, then reload.'}</div>}

        {edit?.kind === 'client' && (
          <form onSubmit={submit} className="card" style={{ padding: 18, marginBottom: 14 }}>
            <h2 style={{ marginBottom: 12 }}>{row.id ? 'Edit client' : 'New client'}</h2>
            <Field label="Name" value={row.name} onChange={set('name')} />
            <Field label="Email" type="email" value={row.email} onChange={set('email')} />
            <Field label="Other emails (separated by commas)" value={row.alt_emails} onChange={set('alt_emails')} autoCapitalize="none" />
            <Field label="Company (optional)" value={row.company} onChange={set('company')} />
            <Field label="Offer an invoice when unbilled phone minutes reach" type="number" inputMode="numeric" min="1" value={row.phone_tally_threshold_minutes} onChange={set('phone_tally_threshold_minutes')} placeholder="Minutes (optional)" />
            <Check label="Invoice at month end even below the tally" checked={row.month_end_invoicing} onChange={set('month_end_invoicing')} />
            {saveButtons('Save client')}
          </form>
        )}

        {edit?.kind === 'rate' && (
          <form onSubmit={submit} className="card" style={{ padding: 18, marginBottom: 14 }}>
            <h2 style={{ marginBottom: 12 }}>{row.id ? 'Edit rate' : 'Add a rate'} · {edit.client.name}</h2>
            <div className="form-group">
              <label className="form-label">Service</label>
              <select className="form-control" value={isCustomKey(row.service_key) ? 'custom' : row.service_key}
                onChange={e => { set('service_key')(e.target.value); set('standard_rate')(e.target.value === 'custom' ? '' : catalogRate(e.target.value)) }}>
                {SERVICE_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>
            {(row.service_key === 'custom' || isCustomKey(row.service_key)) && (
              <Field label="Custom service name (as typed on the invoice)" value={isCustomKey(row.service_key) ? customName(row.service_key) : (row.custom_name || '')}
                onChange={v => { set('custom_name')(v); set('service_key')('custom') }} />
            )}
            <Field label="Standard rate (CAD)" type="number" inputMode="decimal" min="0" step="0.01" value={row.standard_rate} onChange={set('standard_rate')} />
            <Field label="Client rate (CAD)" type="number" inputMode="decimal" min="0" step="0.01" value={row.client_rate} onChange={set('client_rate')} />
            <Field label="Allowance quantity (optional)" type="number" inputMode="decimal" min="0" step="0.25" value={row.allowance_quantity} onChange={set('allowance_quantity')} />
            <Field label="Package start date (optional)" type="date" value={row.package_started_on} onChange={set('package_started_on')} />
            <Field label="End date (optional)" type="date" value={row.ends_on} onChange={set('ends_on')} />
            <Check label="Active" checked={row.active} onChange={set('active')} />
            {saveButtons('Save rate')}
          </form>
        )}

        {edit?.kind === 'call' && (
          <form onSubmit={submit} className="card" style={{ padding: 18, marginBottom: 14 }}>
            <h2 style={{ marginBottom: 12 }}>Log a call · {edit.client.name}</h2>
            <Field label="Date" type="date" value={row.call_date} onChange={set('call_date')} />
            <Field label="Minutes" type="number" inputMode="numeric" min="1" step="1" value={row.minutes} onChange={set('minutes')} />
            {parseInt(row.minutes, 10) > 0 && (
              <p style={{ marginBottom: 12, fontWeight: 700 }}>Price: {formatCAD(phoneAmount(parseInt(row.minutes, 10), phoneRatesFor(edit.client, book.invoices, row.call_date || todayET())))}</p>
            )}
            <Field label="Note (optional, only you see it)" value={row.note} onChange={set('note')} />
            {saveButtons('Log call')}
          </form>
        )}

        {book?.available && !edit && (
          <button type="button" className="btn btn-primary" style={{ width: '100%', marginBottom: 14 }} onClick={() => open('client', NEW_CLIENT)}>Add a client</button>
        )}

        {book?.available && book.clients.map(client => {
          const tally = unbilledTally(client)
          const prompt = tallyPrompt(client)
          const saved = clientSavingsToDate(client, book.invoices)
          return (
            <div key={client.id} className="card" style={{ marginBottom: 14, padding: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 19 }}>{client.name}</div>
              <div style={{ color: 'var(--muted)', overflowWrap: 'anywhere' }}>{client.email}{client.company ? ` · ${client.company}` : ''}</div>
              <div style={{ marginTop: 8 }}>Not yet billed: <strong>{tally.minutes} min · {formatCAD(tally.amount)}</strong>{client.phone_tally_threshold_minutes ? ` (tally ${client.phone_tally_threshold_minutes} min)` : ''}</div>
              <div>Saved to date: <strong>{formatCAD(saved)}</strong></div>

              {prompt && (
                <div className="alert alert-warning" style={{ marginTop: 10 }}>
                  {prompt.reason === 'threshold' ? 'The phone tally is reached.' : 'Month end: calls are still unbilled.'}
                </div>
              )}
              {tally.minutes > 0 && (
                <Link to={`/invoice/new?client=${client.id}`} className={`btn ${prompt ? 'btn-navy' : 'btn-ghost'}`} style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>Create draft invoice from calls</Link>
              )}

              {client.rates.length > 0 && <div style={{ marginTop: 12, fontWeight: 700 }}>Rates</div>}
              {client.rates.map(r => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', borderTop: '1px solid var(--border)', padding: '8px 0' }}>
                  <div>
                    <div>{serviceLabel(r.service_key)}: <strong>{formatCAD(Number(r.client_rate))}</strong> <span style={{ color: 'var(--muted)' }}>(standard {formatCAD(Number(r.standard_rate))})</span></div>
                    <div style={{ fontSize: 14, color: 'var(--muted)' }}>
                      {[
                        hasAllowance(r) && `${allowanceLeft(client, r, book.invoices)} of ${Number(r.allowance_quantity)} left`,
                        r.package_started_on && `since ${r.package_started_on}`,
                        r.ends_on && `ends ${r.ends_on}`,
                        !r.active && 'Off',
                      ].filter(Boolean).join(' · ')}
                      {isExpired(r) && <strong style={{ color: 'var(--danger)' }}> · Expired</strong>}
                    </div>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => open('rate', { ...r, allowance_quantity: r.allowance_quantity ?? '', package_started_on: r.package_started_on || '', ends_on: r.ends_on || '', custom_name: isCustomKey(r.service_key) ? customName(r.service_key) : '' }, client)}>Edit</button>
                </div>
              ))}

              {tally.calls.length > 0 && <div style={{ marginTop: 12, fontWeight: 700 }}>Unbilled calls</div>}
              {tally.calls.map(c => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', borderTop: '1px solid var(--border)', padding: '8px 0' }}>
                  <div>{c.call_date} · {c.minutes} min · {formatCAD(Number(c.amount))}{c.note && <div style={{ fontSize: 14, color: 'var(--muted)' }}>{c.note}</div>}</div>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => removeCall(c)}>Remove</button>
                </div>
              ))}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => open('call', { call_date: todayET(), minutes: '', note: '' }, client)}>Log a call</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => open('rate', newRate(client.id), client)}>Add a rate</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => open('client', { ...client, alt_emails: (client.alt_emails || []).join(', '), phone_tally_threshold_minutes: client.phone_tally_threshold_minutes ?? '' })}>Edit client</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
