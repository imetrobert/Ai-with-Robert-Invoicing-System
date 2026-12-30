import { useState, useEffect, Fragment } from 'react'
import { savingsOf } from '../lib/savings'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { logEmailSend } from '../lib/emailLog'
import Navbar from './Navbar'
import { generateInvoicePDF } from '../lib/pdfGenerator'
import { sendInvoiceEmail } from '../lib/emailService'
import { brandOf, brandCssVars, CONTACT } from '../lib/brands'
import { issuerView, taxStatus, neqPending, LEGACY_ISSUER } from '../lib/issuer'
import { fetchIssuer, fetchProfiles } from '../lib/profiles'
import { fetchTaxSettings } from '../lib/taxSettings'
import { taxNumberText, invoiceTaxNumbers } from '../lib/taxNumbers'
import IssuerHeader from './IssuerHeader'
import { setBrandTheme } from '../lib/brandTheme'
import { t, langOf, fmtPct } from '../lib/i18n'
import { formatCAD, formatDate, formatDateShort, STATUS_COLORS, daysOverdue, getProvinceTaxLabel, getProvinceTaxRate, utcToETDateStr, todayET } from '../lib/invoiceUtils'
import { amountPaid, balanceDue, isPartlyPaid, paymentsOf, withPayment, withoutPayment } from '../lib/payments'
import { nextMonthly } from '../lib/recurring'
import { DEFAULT_CADENCE, remindedStage } from '../lib/reminderRules.js'
import { fetchReminderCadence, recordReminder } from '../lib/reminders'

export default function InvoiceView() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [invoice, setInvoice] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [emailLoading, setEmailLoading] = useState(false)
  const [emailMsg, setEmailMsg] = useState(null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)
  const [showResendModal, setShowResendModal] = useState(false)
  // Record a payment (partial or full)
  const [payAmount, setPayAmount] = useState('')
  const [payDate, setPayDate] = useState(todayET())
  const [payMethod, setPayMethod] = useState('')
  const [payMsg, setPayMsg] = useState(null)
  const [issuer, setIssuer] = useState(LEGACY_ISSUER)
  const [issuerError, setIssuerError] = useState('')
  const [notices, setNotices] = useState({ neq: false, smallSupplier: false })

  async function savePayments(next) {
    const { error } = await supabase.from('invoices').update(next).eq('id', id)
    if (error) { setPayMsg({ type: 'error', text: error.message }); return false }
    setInvoice(prev => ({ ...prev, ...next }))
    return true
  }
  async function addPayment() {
    const amount = parseFloat(payAmount)
    if (!(amount > 0)) { setPayMsg({ type: 'error', text: 'Enter the amount received.' }); return }
    const next = withPayment(invoice, { date: payDate, amount, method: payMethod })
    if (await savePayments(next)) {
      setPayAmount(''); setPayMethod('')
      const left = balanceDue({ ...invoice, ...next })
      setPayMsg({ type: 'success', text: next.status === 'paid' ? 'Payment recorded. Fully paid: marked as Paid.' : `Payment recorded. ${formatCAD(left)} left to pay.` })
      if (next.status === 'paid' && invoice.client_email) setShowResendModal(true)
    }
  }
  async function removePayment(i) {
    if (!window.confirm('Remove this payment?')) return
    if (await savePayments(withoutPayment(invoice, i))) setPayMsg({ type: 'success', text: 'Payment removed.' })
  }
  async function toggleRepeat() {
    const on = !invoice.repeat_monthly
    const next = { repeat_monthly: on, repeat_next: on ? (invoice.repeat_next || nextMonthly(invoice.service_date)) : invoice.repeat_next }
    const { error } = await supabase.from('invoices').update(next).eq('id', id)
    if (!error) setInvoice(prev => ({ ...prev, ...next }))
    else setPayMsg({ type: 'error', text: error.message })
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session))
    fetchInvoice()
  }, [id])

  async function fetchInvoice() {
    const { data, error } = await supabase.from('invoices').select('*').eq('id', id).single()
    if (error || !data) { navigate('/'); return }
    setInvoice(data)
    setBrandTheme(brandOf(data).id)
    try { setIssuer(await fetchIssuer(data.id)) }
    catch (e) { setIssuerError(e.message) }
    const [book, tax] = await Promise.all([fetchProfiles(), fetchTaxSettings()])
    if (book.available) {
      const profile = book.profiles.find(p => p.id === data.profile_id)
      const entity = book.entities.find(e => profile ? e.id === profile.entity_id : e.is_primary)
      const draft = data.status === 'draft' && !data.emailed_at && !data.issuer_locked
      setNotices({
        neq: !!entity && neqPending(entity),
        smallSupplier: draft && !!data.gst_enabled && !taxStatus({ entity, taxSettings: tax, brandId: brandOf(data).id }).registered,
      })
    }
    setLoading(false)
  }

  // A draft that charges tax while its sender is not registered must be fixed before it goes anywhere.
  const taxBlocked = () => {
    if (!notices.smallSupplier || !invoice.gst_enabled) return false
    setEmailMsg({ type: 'error', text: 'This draft charges GST/QST but you are not registered. Edit it and save once to remove the tax.' })
    return true
  }

  async function handlePDF() {
    if (taxBlocked()) return
    setPdfLoading(true)
    try { await generateInvoicePDF(invoice, await fetchIssuer(invoice.id)) }
    catch (e) { alert('PDF failed: ' + e.message) }
    setPdfLoading(false)
  }

  const [cadence, setCadence] = useState(DEFAULT_CADENCE)
  useEffect(() => { fetchReminderCadence().then(setCadence) }, [])

  async function handleEmail() {
    if (!invoice.client_email) {
      setEmailMsg({ type: 'error', text: 'No client email on this invoice. Edit it to add one.' })
      return
    }
    if (taxBlocked()) return
    setEmailLoading(true); setEmailMsg(null)
    try {
      await sendInvoiceEmail(invoice, { issuer: await fetchIssuer(invoice.id) })
      logEmailSend(invoice)
      const now = new Date().toISOString()
      // email_log records every send (not just the latest) so the EmailJS
      // quota tracker on the dashboard can count actual sends per cycle,
      // not just distinct invoices.
      const emailLog = [...(invoice.email_log || []), now]
      // Emailing a draft sends it: mark it Sent, or overdue tracking and the reminder button never apply.
      const sentNow = invoice.status === 'draft' ? { status: 'sent' } : {}
      await supabase.from('invoices').update({ emailed_at: now, email_log: emailLog, ...sentNow }).eq('id', id)
      setInvoice(prev => ({ ...prev, emailed_at: now, email_log: emailLog, ...sentNow }))
      setEmailMsg({ type: 'success', text: `Emailed to ${invoice.client_email}!` + (sentNow.status ? ' Marked as Sent.' : '') })
    } catch (e) {
      const msg = e?.text || e?.message || (typeof e === 'string' ? e : JSON.stringify(e)) || 'Unknown error'
      setEmailMsg({ type: 'error', text: 'Email failed: ' + msg })
    }
    setEmailLoading(false)
  }

  async function handleReminder() {
    if (!invoice.client_email) {
      setEmailMsg({ type: 'error', text: 'No client email on this invoice. Edit it to add one.' })
      return
    }
    setEmailLoading(true); setEmailMsg(null)
    try {
      await sendInvoiceEmail(invoice, { reminder: true, issuer: await fetchIssuer(invoice.id) })
      logEmailSend(invoice)
      const now = new Date().toISOString()
      const emailLog = [...(invoice.email_log || []), now]
      const nextStage = Math.min(remindedStage(invoice, cadence) + 1, cadence.length)
      const { error } = await recordReminder(id, now, emailLog, nextStage)
      if (error) throw new Error(error)
      setInvoice(prev => ({ ...prev, reminded_at: now, email_log: emailLog, reminder_count: nextStage }))
      setEmailMsg({ type: 'success', text: `Reminder emailed to ${invoice.client_email}!` })
    } catch (e) {
      const msg = e?.text || e?.message || (typeof e === 'string' ? e : JSON.stringify(e)) || 'Unknown error'
      setEmailMsg({ type: 'error', text: 'Reminder failed: ' + msg })
    }
    setEmailLoading(false)
  }

  async function handleStatusChange(newStatus) {
    if (newStatus !== 'draft' && taxBlocked()) return
    setStatusSaving(true)
    const { error } = await supabase.from('invoices').update({ status: newStatus }).eq('id', id)
    if (error) { setEmailMsg({ type: 'error', text: error.message }); setStatusSaving(false); return }
    setInvoice(prev => ({ ...prev, status: newStatus }))
    setStatusSaving(false)
    if (newStatus === 'paid' && invoice.client_email) {
      setShowResendModal(true)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    const { error } = await supabase.from('invoices').delete().eq('id', id)
    if (error) { alert('Delete failed: ' + error.message); setDeleting(false); return }
    navigate('/')
  }

  if (loading) return (
    <div className="app-layout"><Navbar session={session} />
      <div className="main-content" style={{ textAlign: 'center', paddingTop: 60, color: 'var(--muted)' }}>Loading…</div>
    </div>
  )

  const sc = STATUS_COLORS[invoice.status] || STATUS_COLORS.draft
  const services = Array.isArray(invoice.services) ? invoice.services : []
  const taxLabel = getProvinceTaxLabel(invoice.province)
  const taxRate = getProvinceTaxRate(invoice.province)
  const brand = brandOf(invoice)
  const late = daysOverdue(invoice)
  // The document card reads like the client's copy, in the invoice's language. Buttons and tools stay English.
  const lang = langOf(invoice)
  const L = (k, v) => t(lang, k, v)
  const money = v => formatCAD(v, lang)
  const who = issuerView(issuer, brand, lang, CONTACT.email)
  const docTaxLabel = getProvinceTaxLabel(invoice.province, lang)
  const taxNos = taxNumberText(lang, invoiceTaxNumbers(invoice))

  return (
    <div className="app-layout">
      <Navbar session={session} />
      <div className="main-content invoice-view">

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-ghost btn-sm">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="15 18 9 12 15 6"/></svg>
            Back
          </Link>
          <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--blue)', fontSize: 14 }}>{invoice.invoice_number}</span>
          <span className={`badge badge-${invoice.status}`}>{sc.label}</span>
          {late > 0 && <span className="badge badge-overdue">Overdue {late} day{late !== 1 ? 's' : ''}</span>}
          {invoice.emailed_at && (
            <span style={{ fontSize: 14, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
              Emailed {formatDateShort(utcToETDateStr(invoice.emailed_at))}
            </span>
          )}
          {/* A click here is the public invoice page loading, never the email being opened: say so, and use a pointer
              rather than an eye, which read as "seen". */}
          <span style={{ fontSize: 14, color: (invoice.view_count || 0) > 0 ? 'var(--blue)' : 'var(--muted)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            title="Counts clicks on the invoice link, not email views">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 2v18l5.2-5.2 3.3 6.7 3-1.5-3.3-6.6L19 12z"/></svg>
            {invoice.view_count || 0} invoice link click{invoice.view_count !== 1 ? 's' : ''}
            <span style={{ color: 'var(--muted)', fontWeight: 400 }}>· clicks on the link, not email views</span>
            {invoice.first_viewed_at ? <span style={{ color: 'var(--muted)', fontWeight: 400 }}>· first clicked {formatDateShort(utcToETDateStr(invoice.first_viewed_at))}</span> : null}
          </span>
          <span style={{ fontSize: 14, color: (invoice.pdf_download_count || 0) > 0 ? 'var(--blue)' : 'var(--muted)', fontWeight: 600 }}>
            ⬇ {invoice.pdf_download_count || 0} PDF download{invoice.pdf_download_count !== 1 ? 's' : ''}
          </span>
        </div>

        <div className="invoice-actions">
          <Link to={`/invoice/${id}/edit`} className="btn btn-ghost btn-sm">Edit</Link>
          <Link to={`/invoice/new?from=${id}`} className="btn btn-ghost btn-sm">Duplicate</Link>
          <button className="btn btn-primary btn-sm" onClick={handlePDF} disabled={pdfLoading}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            {pdfLoading ? 'Generating…' : 'Download PDF'}
          </button>
          <button className="btn btn-sm" style={{ background: '#f0fdf4', color: '#15803d', border: '1px solid #86efac' }} onClick={handleEmail} disabled={emailLoading}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            {emailLoading ? 'Sending…' : 'Email Invoice'}
          </button>
          {invoice.status === 'sent' && (
            <button className="btn btn-sm" style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fca5a5' }} onClick={handleReminder} disabled={emailLoading}>
              {emailLoading ? 'Sending…' : (invoice.reminded_at ? 'Send another reminder' : 'Send reminder')}
            </button>
          )}
          <button className="btn btn-danger btn-sm" onClick={() => setShowDeleteModal(true)}>Delete</button>
        </div>

        {invoice.status === 'sent' && (
          <div style={{ fontSize: 13, color: '#64748b', margin: '-4px 0 10px' }}>
            {remindedStage(invoice, cadence) > 0
              ? `Reminder ${Math.min(remindedStage(invoice, cadence), cadence.length)} of ${cadence.length} · last sent ${formatDate(invoice.reminded_at)}`
              : `${cadence.length} reminders set: first at ${cadence[0]} days past due`}
          </div>
        )}

        {emailMsg && (
          <div className={`alert alert-${emailMsg.type === 'success' ? 'success' : 'error'}`}>{emailMsg.text}</div>
        )}

        {issuerError && <div className="alert alert-error">{issuerError}</div>}
        {notices.neq && <div className="alert" style={{ background: '#fef9c3', color: '#854d0e' }}>NEQ pending: only you see this. Nothing is printed for it until you enter the number in Business profiles.</div>}
        {notices.smallSupplier && invoice.gst_enabled && <div className="alert alert-error">This draft charges GST/QST but you are not registered. Edit it and save once to remove the tax.</div>}

        <div className="card" style={brandCssVars(brand)}>
          <IssuerHeader brand={brand} who={who} heading={L('invoice')} number={invoice.invoice_number} />

          <div className="card-body">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--blue)', fontWeight: 700, marginBottom: 4 }}>{L('billTo')}</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{invoice.client_company || invoice.client_name}</div>
                {invoice.client_company && invoice.client_name && <div style={{ color: 'var(--muted)', fontSize: 14 }}>{L('attn')} {invoice.client_name}</div>}
                {invoice.client_email && <div style={{ color: 'var(--muted)', fontSize: 14 }}>{invoice.client_email}</div>}
                {(invoice.address_line1 || invoice.address_city) && (
                  <div style={{ color: 'var(--muted)', fontSize: 14, marginTop: 3, lineHeight: 1.5 }}>
                    {invoice.address_line1 && <div>{invoice.address_line1}</div>}
                    {invoice.address_line2 && <div>{invoice.address_line2}</div>}
                    <div>{[invoice.address_city, invoice.province, invoice.address_postal].filter(Boolean).join(', ')}</div>
                  </div>
                )}
                {!invoice.address_line1 && invoice.province && <div style={{ color: 'var(--muted)', fontSize: 14 }}>{invoice.province}</div>}
              </div>
              <div style={{ textAlign: 'right' }}>
                <MetaRow label={L('dateOfService')} value={formatDate(invoice.service_date, lang)} />
                <MetaRow label={L('dateIssued')} value={formatDate(utcToETDateStr(invoice.created_at), lang)} />
                {invoice.due_date && <MetaRow label={L('dueDate')} value={formatDate(invoice.due_date, lang)} />}
                {invoice.reminded_at && <MetaRow label="Reminded" value={formatDate(utcToETDateStr(invoice.reminded_at))} />}
                {invoice.emailed_at && <MetaRow label="Emailed" value={formatDate(utcToETDateStr(invoice.emailed_at))} />}
              </div>
            </div>

            <div className="table-scroll">
              <table className="data-table" style={{ marginBottom: 16 }}>
                <thead>
                  <tr>
                    <th>{L('service')}</th>
                    <th>{L('description')}</th>
                    <th style={{ textAlign: 'center' }}>{L('qty')}</th>
                    <th style={{ textAlign: 'right' }}>{L('rate')}</th>
                    <th style={{ textAlign: 'right' }}>{L('amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((svc, i) => {
                    const isWorkshop = svc.service_id === 'group-workshop'
                    const qtyLabel = isWorkshop ? L('workshopQtyShort', { p: svc.people || 1, s: svc.quantity || 1 }) : String(svc.quantity || 1)
                    const amount = isWorkshop
                      ? (svc.people || 1) * (svc.quantity || 1) * (svc.rate || 0)
                      : (svc.quantity || 1) * (svc.rate || 0)
                    const s = savingsOf(svc)
                    return (
                      <Fragment key={i}>
                      <tr>
                        <td style={{ fontWeight: 600 }}>{svc.service_name}</td>
                        <td style={{ color: 'var(--muted)', fontSize: 14 }}>{svc.description}</td>
                        <td style={{ textAlign: 'center' }}>{qtyLabel}</td>
                        <td style={{ textAlign: 'right' }}>{money(svc.rate)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{money(amount)}</td>
                      </tr>
                      {s && (
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'right', fontSize: 13, color: 'var(--success)' }}>{L('savingsNote', { regular: money(s.regular), rate: money(s.charged), saved: money(s.saved) })}</td>
                        </tr>
                      )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {invoice.notes && (
                <div style={{ padding: '10px 14px', background: 'var(--bg)', borderLeft: '3px solid var(--blue)', borderRadius: 4 }}>
                  <div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--blue)', fontWeight: 700, marginBottom: 4 }}>{L('notes')}</div>
                  <p style={{ fontSize: 15, color: 'var(--muted)', whiteSpace: 'pre-line' }}>{invoice.notes}</p>
                </div>
              )}
              <div className="invoice-totals">
                <div className="totals-row"><span>{L('subtotal')}</span><span>{money(invoice.subtotal || 0)}</span></div>
                {invoice.discount_amount > 0 && (
                  <div className="totals-row" style={{ color: 'var(--success)' }}>
                    <span>{L('discount')} {invoice.discount_type === 'percent' ? `(${fmtPct(invoice.discount_value, lang)})` : ''}</span>
                    <span>-{money(invoice.discount_amount)}</span>
                  </div>
                )}
                {invoice.gst_enabled && (
                  <div className="totals-row"><span>{docTaxLabel} ({fmtPct(taxRate, lang)})</span><span>{money(invoice.gst_amount || 0)}</span></div>
                )}
                {isPartlyPaid(invoice) ? (
                  <>
                    <div className="totals-row"><span>{L('invoiceTotal')}</span><span>{money(invoice.total || 0)}</span></div>
                    <div className="totals-row" style={{ color: 'var(--success)' }}><span>{L('amountPaid')}</span><span>-{money(amountPaid(invoice))}</span></div>
                    <div className="totals-row total"><span>{L('balanceDueCad')}</span><span>{money(balanceDue(invoice))}</span></div>
                  </>
                ) : (
                  <div className="totals-row total"><span>{L('totalDueCad')}</span><span>{money(invoice.total || 0)}</span></div>
                )}
              </div>
              <div style={{ marginTop: 12, textAlign: 'right', fontSize: 14, overflowWrap: 'anywhere' }}>
                <div style={{ fontWeight: 700 }}>{L('howToPay')}</div>
                <div>{L('payCheque')}</div>
                <div>{L('payEtransfer')}</div>
              </div>
            </div>
          </div>

          <div style={{ background: brand.accent, color: brand.navy, fontWeight: 600, textAlign: 'center', padding: '10px 16px', fontSize: 13 }}>
            {who.legacy ? L('thanks') : L('thanksName', { name: who.name })} —{' '}
            {invoice.gst_enabled ? L('taxAt', { label: docTaxLabel, rate: fmtPct(taxRate, lang) }) : L('taxNA')}
            {[taxNos, !who.legacy && who.address, who.neq, who.footerNote].filter(Boolean).map((line, i) => <div key={i} style={{ marginTop: 4, fontWeight: 500 }}>{line}</div>)}
          </div>
        </div>

        <div className="card" style={{ marginTop: 12, padding: '12px 16px' }}>
          <div style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 600, marginBottom: 8 }}>Mark as:</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {['draft', 'sent', 'paid'].map(s => (
              <button key={s} className={`btn btn-sm ${invoice.status === s ? 'btn-navy' : 'btn-ghost'}`}
                style={{ flex: 1 }}
                onClick={() => handleStatusChange(s)} disabled={statusSaving || invoice.status === s}>
                {STATUS_COLORS[s].label}
              </button>
            ))}
          </div>
        </div>

        <div className="card" style={{ marginTop: 12, padding: '12px 16px' }}>
          <div style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 600, marginBottom: 8 }}>
            Payments received · {formatCAD(amountPaid(invoice))} of {formatCAD(invoice.total || 0)} · {formatCAD(balanceDue(invoice))} left
          </div>
          {paymentsOf(invoice).map((p, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 15, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <span>{formatDateShort(p.date)}{p.method ? ` · ${p.method}` : ''}</span>
              <span>{formatCAD(p.amount)} <button className="btn btn-ghost btn-sm" onClick={() => removePayment(i)} aria-label="Remove this payment">✕</button></span>
            </div>
          ))}
          {balanceDue(invoice) > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
              <input className="form-input" type="number" inputMode="decimal" min="0" step="0.01" placeholder={`Amount (max ${balanceDue(invoice)})`} value={payAmount} onChange={e => setPayAmount(e.target.value)} />
              <input className="form-input" type="date" value={payDate} onChange={e => setPayDate(e.target.value)} />
              <input className="form-input" placeholder="How (Interac, cheque…), optional" value={payMethod} onChange={e => setPayMethod(e.target.value)} />
              <button className="btn btn-navy btn-sm" onClick={addPayment}>Record payment</button>
            </div>
          )}
          {payMsg && <div className={`alert alert-${payMsg.type === 'success' ? 'success' : 'error'}`} style={{ marginTop: 8 }}>{payMsg.text}</div>}
        </div>

        <div className="card" style={{ marginTop: 12, padding: '12px 16px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={!!invoice.repeat_monthly} onChange={toggleRepeat} />
            Repeat monthly
          </label>
          <div style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
            {invoice.repeat_monthly
              ? `The dashboard offers next month's copy on ${formatDate(invoice.repeat_next)}. You review it before it is sent.`
              : 'For monthly clients: the dashboard reminds you each month and makes the new draft in one tap.'}
          </div>
        </div>
      </div>

      {showResendModal && (
        <div className="modal-overlay" onClick={() => setShowResendModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Send Payment Confirmation?</h3>
            <p>
              Would you like to send <strong>{invoice.client_name}</strong> a payment confirmation email showing their invoice as <strong>PAID</strong>?
            </p>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowResendModal(false)}>No thanks</button>
              <button className="btn btn-primary" onClick={async () => {
                setShowResendModal(false)
                setEmailLoading(true)
                setEmailMsg(null)
                try {
                  await sendInvoiceEmail({ ...invoice, status: 'paid' }, { issuer: await fetchIssuer(invoice.id) })
                  logEmailSend(invoice)
                  const now = new Date().toISOString()
                  const emailLog = [...(invoice.email_log || []), now]
                  await supabase.from('invoices').update({ emailed_at: now, email_log: emailLog }).eq('id', id)
                  setInvoice(prev => ({ ...prev, emailed_at: now, email_log: emailLog }))
                  setEmailMsg({ type: 'success', text: `Payment confirmation sent to ${invoice.client_email}!` })
                } catch (e) {
                  const msg = e?.text || e?.message || 'Unknown error'
                  setEmailMsg({ type: 'error', text: 'Email failed: ' + msg })
                }
                setEmailLoading(false)
              }}>
                Yes, Send Confirmation
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="modal-overlay" onClick={() => setShowDeleteModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Delete Invoice?</h3>
            <p>Permanently delete <strong>{invoice.invoice_number}</strong> for <strong>{invoice.client_name}</strong>? This cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowDeleteModal(false)}>Cancel</button>
              <button className="btn btn-danger" onClick={handleDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Yes, Delete'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MetaRow({ label, value }) {
  return (
    <div style={{ marginBottom: 4 }}>
      <span style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--muted)', marginRight: 6 }}>{label}:</span>
      <span style={{ fontWeight: 600, fontSize: 15 }}>{value}</span>
    </div>
  )
}
