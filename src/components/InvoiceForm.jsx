import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Navbar from './Navbar'
import { LANGS } from '../lib/i18n'
import { getServices } from '../lib/services'
import LeadImport, { suggestServiceIds } from './LeadImport'
import { usualServiceLines } from '../lib/usualServices'
import { BRAND_LIST, DEFAULT_BRAND, brandOf } from '../lib/brands'
import { nextMonthly } from '../lib/recurring'
import { setBrandTheme } from '../lib/brandTheme'
import { fetchTaxSettings, NO_TAX_SETTINGS, numbersFor, activeFor } from '../lib/taxSettings'
import { generateInvoiceNumber, calculateTotals, formatCAD, getProvinceTaxLabel, getProvinceTaxRate, CANADIAN_PROVINCES, PAYMENT_TERMS, DEFAULT_TERMS_DAYS, addDays, todayET } from '../lib/invoiceUtils'

// Business lines are open-ended (service name + description + qty x rate), so they
// are stored as 'custom' lines — the same shape Seniors already uses for its
// "Custom Service" option, which every total/PDF/email path already handles.
const EMPTY_LINE = (brand = DEFAULT_BRAND) => ({
  _id: Math.random().toString(36).slice(2),
  service_id: brand === 'business' ? 'custom' : '', service_name: '', description: '',
  quantity: 1, people: 1, rate: 0,
})

const BRAND_KEY = 'invoiceBrand'
function initialBrand(searchParams) {
  const q = searchParams.get('brand')
  if (q === 'seniors' || q === 'business') return q
  try {
    const saved = localStorage.getItem(BRAND_KEY)
    if (saved === 'seniors' || saved === 'business') return saved
  } catch (_) { /* storage unavailable */ }
  return DEFAULT_BRAND
}

function NumInput({ value, onChange, min = '0', step = '1', style = {}, label }) {
  return (
    <div style={{ marginBottom: 0 }}>
      {label && <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>{label}</label>}
      <input
        type="number" inputMode="decimal" min={min} step={step}
        className="form-control"
        style={{ ...style, fontSize: 16 }}
        value={value}
        onChange={onChange}
        onFocus={e => e.target.select()}
      />
    </div>
  )
}

function AutocompleteField({
  label, value, onChange, suggestions, onSelect,
  placeholder, type = 'text', required = false, inputRef,
}) {
  const [show, setShow] = useState(false)
  const [filtered, setFiltered] = useState([])

  function handleChange(val) {
    onChange(val)
    if (val.length > 0) {
      const matches = suggestions.filter(s =>
        s.toLowerCase().includes(val.toLowerCase())
      )
      setFiltered(matches)
      setShow(matches.length > 0)
    } else {
      setShow(false)
    }
  }

  function handleSelect(val) {
    onSelect ? onSelect(val) : onChange(val)
    setShow(false)
  }

  return (
    <div className="form-group">
      {label && (
        <label className="form-label">
          {label}{required && <span className="required"> *</span>}
        </label>
      )}
      <div className="autocomplete-wrapper">
        <input
          ref={inputRef}
          type={type}
          className="form-control"
          value={value}
          placeholder={placeholder}
          required={required}
          autoComplete="off"
          onChange={e => handleChange(e.target.value)}
          onFocus={() => {
            if (value && suggestions.length) {
              const matches = suggestions.filter(s =>
                s.toLowerCase().includes(value.toLowerCase())
              )
              setFiltered(matches)
              setShow(matches.length > 0)
            }
          }}
          onBlur={() => setTimeout(() => setShow(false), 150)}
        />
        {show && (
          <div className="autocomplete-list">
            {filtered.map((item, i) => (
              <div
                key={i}
                className="autocomplete-item"
                onMouseDown={() => handleSelect(item)}
              >
                {item}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function InvoiceForm() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEditing = Boolean(id)
  const [searchParams] = useSearchParams()

  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [brand, setBrand] = useState(() => (id ? DEFAULT_BRAND : initialBrand(searchParams)))
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [language, setLanguage] = useState('en')
  const [clientCompany, setClientCompany] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [province, setProvince] = useState('')
  const [addressLine1, setAddressLine1] = useState('')
  const [addressLine2, setAddressLine2] = useState('')
  const [addressCity, setAddressCity] = useState('')
  const [addressPostal, setAddressPostal] = useState('')
  const [serviceDate, setServiceDate] = useState(new Date().toISOString().split('T')[0])
  const [lineItems, setLineItems] = useState(() => [EMPTY_LINE(id ? DEFAULT_BRAND : initialBrand(searchParams))])
  const [discountType, setDiscountType] = useState('none')
  const [discountValue, setDiscountValue] = useState('')
  const [gstEnabled, setGstEnabled] = useState(false)
  const [taxSettings, setTaxSettings] = useState(NO_TAX_SETTINGS)
  const [showNumbers, setShowNumbers] = useState(true)
  const [storedNumbers, setStoredNumbers] = useState({ gst: '', qst: '' })   // numbers already saved on the invoice being edited
  const [notes, setNotes] = useState('')
  const [dueDate, setDueDate] = useState(() => addDays(todayET(), DEFAULT_TERMS_DAYS))
  const [status, setStatus] = useState('draft')

  const [allClients, setAllClients] = useState([])
  const [nameSuggestions, setNameSuggestions]     = useState([])
  const [companySuggestions, setCompanySuggestions] = useState([])
  const [emailSuggestions, setEmailSuggestions]   = useState([])
  const [addr1Suggestions, setAddr1Suggestions]   = useState([])
  const [addr2Suggestions, setAddr2Suggestions]   = useState([])
  const [citySuggestions, setCitySuggestions]     = useState([])
  const [postalSuggestions, setPostalSuggestions] = useState([])
  const [notesSuggestions, setNotesSuggestions]   = useState([])

  const clientInputRef = useRef(null)
  const leadApplied = useRef(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session))
    fetchClients()
    // Tax settings: when registered, a brand-new invoice starts with tax ON (a copy keeps its source's choice).
    fetchTaxSettings().then(s => {
      setTaxSettings(s)
      if (!id && !searchParams.get('from')) setShowNumbers(s.show)
    })
    if (isEditing) loadInvoice()
    else if (searchParams.get('from')) copyFrom(searchParams.get('from'), searchParams.get('repeat') === '1')
  }, [id])

  // The app's colours follow the brand of the invoice being written or edited.
  useEffect(() => { setBrandTheme(brand) }, [brand])

  // New invoices start with tax on when registered for this brand (a copy keeps its source's choice).
  useEffect(() => {
    if (!isEditing && !searchParams.get('from')) setGstEnabled(activeFor(taxSettings, brand))
  }, [taxSettings, brand])

  // New invoices: (re)generate the number whenever the brand changes, because each
  // brand has its own sequence. Editing keeps the number it was created with.
  useEffect(() => {
    if (!isEditing) generateNumber(brand)
  }, [id, brand])

  async function fetchClients() {
    const { data } = await supabase
      .from('invoices')
      .select('client_name, client_company, client_email, address_line1, address_line2, address_city, address_postal, province, notes, language, brand, services')
      .order('created_at', { ascending: false })

    if (!data) return
    setAllClients(data)
    applyLeadParams(data)

    const unique = (arr) => [...new Set(arr.filter(Boolean))]
    setNameSuggestions(unique(data.map(r => r.client_name)))
    setCompanySuggestions(unique(data.map(r => r.client_company)))
    setEmailSuggestions(unique(data.map(r => r.client_email)))
    setAddr1Suggestions(unique(data.map(r => r.address_line1)))
    setAddr2Suggestions(unique(data.map(r => r.address_line2)))
    setCitySuggestions(unique(data.map(r => r.address_city)))
    setPostalSuggestions(unique(data.map(r => r.address_postal)))
    setNotesSuggestions(unique(data.map(r => r.notes)))
  }

  async function generateNumber(forBrand) {
    const { data } = await supabase.from('invoices').select('invoice_number')
    setInvoiceNumber(generateInvoiceNumber((data || []).map(r => r.invoice_number), forBrand))
  }

  function changeBrand(next) {
    if (isEditing || next === brand) return
    setBrand(next)
    try { localStorage.setItem(BRAND_KEY, next) } catch (_) { /* storage unavailable */ }
    // Nothing entered yet -> start the new brand with a clean first line.
    if (lineItems.every(l => !l.service_name)) setLineItems([EMPTY_LINE(next)])
    else if (next === 'business') {
      setLineItems(prev => prev.map(l => (l.service_name || l.service_id ? l : { ...l, service_id: 'custom' })))
    }
  }

  async function loadInvoice() {
    const { data, error } = await supabase.from('invoices').select('*').eq('id', id).single()
    if (error || !data) { navigate('/'); return }
    setBrand(brandOf(data).id)
    setStoredNumbers({ gst: data.gst_number || '', qst: data.qst_number || '' })
    setShowNumbers(data.show_tax_numbers !== false)
    setInvoiceNumber(data.invoice_number)
    setLanguage(data.language === 'fr' ? 'fr' : 'en')
    setClientCompany(data.client_company || '')
    setClientName(data.client_name)
    setClientEmail(data.client_email || '')
    setProvince(data.province || '')
    setAddressLine1(data.address_line1 || '')
    setAddressLine2(data.address_line2 || '')
    setAddressCity(data.address_city || '')
    setAddressPostal(data.address_postal || '')
    setServiceDate(data.service_date)
    setLineItems(data.services?.length
      ? data.services.map(s => ({ ...s, _id: Math.random().toString(36).slice(2), people: s.people || 1 }))
      : [EMPTY_LINE(brandOf(data).id)])
    setDiscountType(data.discount_type || 'none')
    setDiscountValue(data.discount_value || '')
    setGstEnabled(data.gst_enabled || false)
    setNotes(data.notes || '')
    setDueDate(data.due_date || '')
    setStatus(data.status || 'draft')
    setLoading(false)
  }

  // Duplicate (#/invoice/new?from=<id>) and the monthly copy (&repeat=1): same client, services, discount,
  // tax and notes; a new number, today's date (or the repeat date) and Draft. Payments are never copied.
  const repeatSource = useRef(null)
  async function copyFrom(fromId, isRepeat) {
    const { data } = await supabase.from('invoices').select('*').eq('id', fromId).single()
    if (!data) return
    leadApplied.current = true
    setBrand(brandOf(data).id)
    setLanguage(data.language === 'fr' ? 'fr' : 'en')
    setClientCompany(data.client_company || '')
    setClientName(data.client_name)
    setClientEmail(data.client_email || '')
    setProvince(data.province || '')
    setAddressLine1(data.address_line1 || '')
    setAddressLine2(data.address_line2 || '')
    setAddressCity(data.address_city || '')
    setAddressPostal(data.address_postal || '')
    const date = isRepeat && data.repeat_next ? data.repeat_next : todayET()
    setServiceDate(date)
    setDueDate(addDays(date > todayET() ? date : todayET(), DEFAULT_TERMS_DAYS))
    setLineItems(data.services?.length
      ? data.services.map(s => ({ ...s, _id: Math.random().toString(36).slice(2), people: s.people || 1 }))
      : [EMPTY_LINE(brandOf(data).id)])
    setDiscountType(data.discount_type || 'none')
    setDiscountValue(data.discount_value || '')
    setGstEnabled(data.gst_enabled || false)
    setNotes(data.notes || '')
    setStatus('draft')
    if (isRepeat) repeatSource.current = data
  }

  // Fill the client block (and a suggested service line) from a saved inquiry or waitlist sign-up.
  // Opened from the toolkit's "Create invoice" button on a Won lead: the address carries the client's details
  // (#/invoice/new?brand=..&lead_name=..&lead_email=..&lead_org=..&lead_lang=..; the part after # never leaves the browser).
  // A returning client also gets their saved address and usual services; a new one gets a suggestion from their website request.
  async function applyLeadParams(rows) {
    const name = (searchParams.get('lead_name') || '').trim(), email = (searchParams.get('lead_email') || '').trim()
    if (isEditing || leadApplied.current || (!name && !email)) return
    leadApplied.current = true
    const lead = { site: brand, name, email, organization: (searchParams.get('lead_org') || '').trim(), language: searchParams.get('lead_lang') === 'fr' ? 'fr' : 'en', extra: {} }
    const em = email.toLowerCase()
    const quoted = quoteLines()
    if (quoted) applyQuoteDiscount()
    const matches = rows.filter(r => (em && String(r.client_email || '').toLowerCase() === em) || (!em && r.client_name === name))
    if (matches.length) {
      importLead(lead, true)
      if (quoted) setLineItems(quoted)
      else prefillUsualServices(matches)
      const c = matches[0]
      if (c.address_line1) setAddressLine1(c.address_line1)
      setAddressLine2(c.address_line2 || '')
      if (c.address_city) setAddressCity(c.address_city)
      if (c.address_postal) setAddressPostal(c.address_postal)
      if (c.province) setProvince(c.province)
      return
    }
    if (email) {
      const { data } = await supabase.from('site_inquiries').select('*').ilike('email', email).order('created_at', { ascending: false }).limit(1)
      if (data && data[0]) { lead.extra = data[0].extra || {}; lead.services = data[0].services || [] }
    }
    importLead(lead)
    if (quoted) setLineItems(quoted)
  }

  // The toolkit's "Create invoice (quoted ... filled in)" button passes the proposal's lines as
  // quote=service-id*quantity,... and the bundle saving as discount=<dollars> (fxQuoteParams() in the toolkit).
  // Unknown ids are skipped; rates always come from this app's own catalog.
  function quoteLines() {
    const q = (searchParams.get('quote') || '').trim()
    if (!q) return null
    const catalog = getServices('business')
    const lines = q.split(',').map(part => {
      const [sid, n] = part.split('*')
      const svc = catalog.find(c => c.id === (sid || '').trim())
      if (!svc) return null
      return { ...EMPTY_LINE('business'), service_id: svc.id, service_name: svc.name, description: svc.description || '', rate: svc.rate, quantity: Math.max(1, parseInt(n, 10) || 1) }
    }).filter(Boolean)
    return lines.length ? lines : null
  }

  function applyQuoteDiscount() {
    const d = parseFloat(searchParams.get('discount') || '')
    if (d > 0) { setDiscountType('amount'); setDiscountValue(String(d)) }
  }

  function importLead(l, skipLines) {
    const target = l.site === 'seniors' ? 'seniors' : 'business'
    if (target !== brand) changeBrand(target)
    setClientName(l.name || '')
    setClientCompany(target === 'business' ? (l.organization || '') : '')
    setClientEmail(l.email || '')
    setLanguage(l.language === 'fr' ? 'fr' : 'en')
    const ids = suggestServiceIds(l, target)
    const catalog = getServices(target)
    if (!skipLines && ids.length && lineItems.every(x => !x.service_name)) {
      setLineItems(ids.map(sid => {
        const svc = catalog.find(c => c.id === sid)
        return { ...EMPTY_LINE(target), service_id: sid, service_name: svc?.name || '', description: svc?.description || '', rate: svc?.rate || 0 }
      }))
    }
    setError('')
  }

  // New invoice, nothing chosen yet: start the service lines from what this client usually gets
  // (services on every one of their recent invoices, with their usual quantity, people and rate).
  function prefillUsualServices(clientRows) {
    if (isEditing || lineItems.some(l => l.service_name)) return
    const usual = usualServiceLines(clientRows, brand)
    if (!usual.length) return
    setLineItems(usual.map(u => ({ ...EMPTY_LINE(brand), ...u })))
  }

  function handleClientSelect(name) {
    setClientName(name)
    const matches = allClients.filter(r => r.client_name === name)
    if (!matches.length) return
    prefillUsualServices(matches)

    // allClients is fetched ordered by created_at descending, so matches[0]
    // is this client's most recent invoice — use it as the source of truth
    // for auto-fill instead of requiring every past invoice to match exactly.
    const c = matches[0]
    if (!isEditing && c.language) setLanguage(c.language === 'fr' ? 'fr' : 'en')
    if (brand === 'business' && c.client_company) setClientCompany(c.client_company)
    if (c.client_email)   setClientEmail(c.client_email)
    if (c.address_line1)  setAddressLine1(c.address_line1)
    setAddressLine2(c.address_line2 || '')
    if (c.address_city)   setAddressCity(c.address_city)
    if (c.address_postal) setAddressPostal(c.address_postal)
    if (c.province)       setProvince(c.province)
  }

  // Business: picking a company fills the contact from that company's latest invoice.
  function handleCompanySelect(company) {
    setClientCompany(company)
    const c = allClients.find(r => r.client_company === company)
    if (!c) return
    prefillUsualServices(allClients.filter(r => r.client_company === company))
    if (!isEditing && c.language) setLanguage(c.language === 'fr' ? 'fr' : 'en')
    if (c.client_name)    setClientName(c.client_name)
    if (c.client_email)   setClientEmail(c.client_email)
    if (c.address_line1)  setAddressLine1(c.address_line1)
    setAddressLine2(c.address_line2 || '')
    if (c.address_city)   setAddressCity(c.address_city)
    if (c.address_postal) setAddressPostal(c.address_postal)
    if (c.province)       setProvince(c.province)
  }

  function handleServiceSelect(idx, serviceId) {
    // Business "Custom" (empty id or 'custom') keeps the open-ended fields blank.
    const svc = getServices(brand).find(s => s.id === serviceId)
    setLineItems(prev => prev.map((item, i) => {
      if (i !== idx) return item
      // Business "Custom": keep whatever has been typed, just mark it open-ended.
      if (!svc && brand === 'business') return { ...item, service_id: 'custom' }
      return {
        ...item, service_id: serviceId,
        service_name: svc?.name || '', description: svc?.description || '',
        rate: svc?.rate || 0, quantity: 1, people: 1,
      }
    }))
  }

  function updateLine(idx, field, value) {
    const v = (field === 'quantity' || field === 'people' || field === 'rate') && value === '' ? 0 : value
    setLineItems(prev => prev.map((item, i) => i !== idx ? item : { ...item, [field]: v }))
  }

  function addLine() { setLineItems(prev => [...prev, EMPTY_LINE(brand)]) }
  function removeLine(idx) {
    if (lineItems.length === 1) return
    setLineItems(prev => prev.filter((_, i) => i !== idx))
  }

  const totals = calculateTotals(lineItems, discountType, parseFloat(discountValue) || 0, gstEnabled, province)
  const taxLabel = getProvinceTaxLabel(province)
  const taxRate = getProvinceTaxRate(province)

  function lineTotal(item) {
    const people = item.service_id === 'group-workshop' ? (parseFloat(item.people) || 1) : 1
    return people * (parseFloat(item.quantity) || 1) * (parseFloat(item.rate) || 0)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!clientName.trim()) { setError('Client name is required.'); return }
    if (lineItems.every(l => !l.service_name)) { setError('Add at least one service.'); return }
    setSaving(true); setError('')

    const payload = {
      invoice_number: invoiceNumber, brand, language, client_name: clientName.trim(),
      client_company: brand === 'business' ? (clientCompany.trim() || null) : null,
      client_email: clientEmail.trim() || null, province: province || null,
      address_line1: addressLine1.trim() || null,
      address_line2: addressLine2.trim() || null,
      address_city: addressCity.trim() || null,
      address_postal: addressPostal.trim() || null,
      service_date: serviceDate, services: lineItems.filter(l => l.service_name),
      discount_type: discountType,
      discount_value: discountType !== 'none' ? parseFloat(discountValue) || 0 : 0,
      discount_amount: totals.discountAmount, gst_enabled: gstEnabled,
      gst_amount: totals.gstAmount, subtotal: totals.subtotal,
      total: totals.total, notes: notes.trim() || null, status,
      due_date: dueDate || null,
    }
    // Keep a copy of the registration numbers on invoices that charge tax (older invoices keep the ones they had).
    // Only added when there is something to save, so invoices without tax never touch these columns.
    if (gstEnabled) {
      const mine = activeFor(taxSettings, brand) ? numbersFor(taxSettings, brand) : { gst: '', qst: '' }
      const g = storedNumbers.gst || mine.gst
      const q = storedNumbers.qst || mine.qst
      if (g) payload.gst_number = g
      if (q) payload.qst_number = q
      if (g || q) payload.show_tax_numbers = showNumbers
    }

    let result
    if (isEditing) result = await supabase.from('invoices').update(payload).eq('id', id)
    else {
      result = await supabase.from('invoices').insert([payload]).select().single()
      // The number was picked when the form opened. If another invoice took it since (a second tab, or a save
      // from another device), take the next free number and save again instead of showing "duplicate key".
      for (let tries = 0; tries < 3 && result.error && /invoice_number/.test(result.error.message || ''); tries++) {
        const { data: nums } = await supabase.from('invoices').select('invoice_number')
        payload.invoice_number = generateInvoiceNumber((nums || []).map(r => r.invoice_number), brand)
        setInvoiceNumber(payload.invoice_number)
        result = await supabase.from('invoices').insert([payload]).select().single()
      }
    }

    if (result.error) { setError(result.error.message); setSaving(false); return }
    // A monthly copy was made: the original now offers the following month.
    if (!isEditing && repeatSource.current) {
      const src = repeatSource.current
      await supabase.from('invoices').update({ repeat_next: nextMonthly(src.repeat_next || src.service_date) }).eq('id', src.id)
    }
    navigate(isEditing ? `/invoice/${id}` : result.data?.id ? `/invoice/${result.data.id}` : '/')
  }

  if (loading) return (
    <div className="app-layout"><Navbar session={session} />
      <div className="main-content" style={{ textAlign: 'center', paddingTop: 60, color: 'var(--muted)' }}>Loading…</div>
    </div>
  )

  return (
    <div className="app-layout">
      <Navbar session={session} />
      <div className="main-content">
        <div className="page-header">
          <h1>{isEditing ? 'Edit Invoice' : 'New Invoice'} <span style={{ fontSize: 13, fontWeight: 700, color: brandOf(brand).accentText, marginLeft: 6 }}>· {brandOf(brand).label}</span></h1>
          <Link to={isEditing ? `/invoice/${id}` : '/'} className="btn btn-ghost btn-sm">Cancel</Link>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSave}>
          {/* Invoice Details */}
          <div className="card" style={{ marginBottom: 12 }}>
            <div className="card-header"><h2>Invoice Details</h2></div>
            <div className="card-body">
              {!isEditing && <LeadImport onPick={importLead} />}
              <div className="form-group">
                <label className="form-label">Brand</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {BRAND_LIST.map(b => {
                    const active = b.id === brand
                    return (
                      <button
                        key={b.id} type="button"
                        onClick={() => changeBrand(b.id)}
                        disabled={isEditing && !active}
                        aria-pressed={active}
                        style={{
                          flex: 1, padding: '10px 8px', borderRadius: 8, fontSize: 14, fontWeight: 700,
                          cursor: isEditing ? 'default' : 'pointer',
                          border: `2px solid ${active ? b.accent : 'var(--border)'}`,
                          background: active ? b.tint : 'white',
                          color: active ? b.accentText : 'var(--muted)',
                          opacity: isEditing && !active ? 0.45 : 1,
                        }}
                      >
                        {b.label}
                      </button>
                    )
                  })}
                </div>
                {isEditing && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>The brand can't change on a saved invoice (it sets the invoice number).</div>}
              </div>

              <div className="form-group">
                <label className="form-label">Invoice language</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {LANGS.map(l => {
                    const active = l.id === language
                    return (
                      <button
                        key={l.id} type="button"
                        onClick={() => setLanguage(l.id)}
                        aria-pressed={active}
                        style={{
                          flex: 1, padding: '10px 8px', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer',
                          border: `2px solid ${active ? 'var(--navy)' : 'var(--border)'}`,
                          background: active ? 'var(--navy)' : 'white',
                          color: active ? 'white' : 'var(--muted)',
                        }}
                      >
                        {l.label}
                      </button>
                    )
                  })}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>Sets the language of the PDF, email and client link. Your own service names, descriptions and notes stay as you type them.</div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Invoice #</label>
                  <input className="form-control" value={invoiceNumber} readOnly style={{ background: '#f8fafc', color: 'var(--muted)', fontSize: 14 }} />
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-control" value={status} onChange={e => setStatus(e.target.value)}>
                    <option value="draft">Draft</option>
                    <option value="sent">Sent</option>
                    <option value="paid">Paid</option>
                  </select>
                </div>
              </div>

              {brand === 'business' && (
                <AutocompleteField
                  label="Company Name"
                  value={clientCompany}
                  onChange={setClientCompany}
                  onSelect={handleCompanySelect}
                  suggestions={companySuggestions}
                  placeholder="e.g. Tremblay & Associés inc."
                />
              )}

              <AutocompleteField
                label={brand === 'business' ? 'Contact Name' : 'Client Name'}
                required
                inputRef={clientInputRef}
                value={clientName}
                onChange={handleClientSelect}
                onSelect={handleClientSelect}
                suggestions={nameSuggestions}
                placeholder="e.g. Marie Tremblay"
              />

              <AutocompleteField
                label="Client Email"
                type="email"
                value={clientEmail}
                onChange={setClientEmail}
                suggestions={emailSuggestions}
                placeholder="client@email.com"
              />

              <div className="form-group" style={{ maxWidth: 240 }}>
                <label className="form-label">Date of Service <span className="required">*</span></label>
                <input type="date" className="form-control" value={serviceDate} onChange={e => setServiceDate(e.target.value)} required />
              </div>

              <div className="form-group" style={{ maxWidth: 240 }}>
                <label className="form-label">Payment due</label>
                <select
                  className="form-control"
                  value=""
                  onChange={e => { const term = PAYMENT_TERMS.find(x => x.id === e.target.value); if (term) setDueDate(addDays(todayET(), term.days)) }}
                  aria-label="Payment terms"
                >
                  <option value="">Choose terms…</option>
                  {PAYMENT_TERMS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
                <input type="date" className="form-control" style={{ marginTop: 6 }} value={dueDate} onChange={e => setDueDate(e.target.value)} />
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>Terms count from today. Clear the date for no due date. A sent invoice shows as overdue the day after.</div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 12 }}>
                  Client Address <span style={{ color: 'var(--muted)', fontWeight: 400, textTransform: 'none', fontSize: 12 }}>(optional — selecting a client name above auto-fills these)</span>
                </div>

                <AutocompleteField
                  label="Street Address"
                  value={addressLine1}
                  onChange={setAddressLine1}
                  suggestions={addr1Suggestions}
                  placeholder="123 Main Street"
                />

                <AutocompleteField
                  label="Apt / Suite / Unit"
                  value={addressLine2}
                  onChange={setAddressLine2}
                  suggestions={addr2Suggestions}
                  placeholder="Apt 4B"
                />

                <div className="form-row">
                  <AutocompleteField
                    label="City"
                    value={addressCity}
                    onChange={setAddressCity}
                    suggestions={citySuggestions}
                    placeholder="Montreal"
                  />
                  <AutocompleteField
                    label="Postal Code"
                    value={addressPostal}
                    onChange={v => setAddressPostal(v.toUpperCase())}
                    suggestions={postalSuggestions}
                    placeholder="H3Z 2Y7"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Province</label>
                  <select className="form-control" value={province} onChange={e => setProvince(e.target.value)}>
                    {CANADIAN_PROVINCES.map(p => <option key={p.code} value={p.code}>{p.label}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Services */}
          <div className="card" style={{ marginBottom: 12 }}>
            <div className="card-header"><h2>Services</h2></div>
            <div className="card-body">
              <div className="line-items">
                {lineItems.map((item, idx) => (
                  <div key={item._id} className="line-item">
                    {/* Seniors always shows the price-list picker. Business shows it only once a catalog exists. */}
                    {(brand !== 'business' || getServices(brand).length > 0) && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">{brand === 'business' ? 'Quick add' : 'Service'}</label>
                        <select className="form-control" value={item.service_id} onChange={e => handleServiceSelect(idx, e.target.value)}>
                          <option value="">{brand === 'business' ? '— Custom (type below) —' : '— Select a service —'}</option>
                          {getServices(brand).map(s => (
                            <option key={s.id} value={s.id}>{s.name} ({s.rate > 0 ? formatCAD(s.rate) + s.unitLabel : 'Free'})</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {(item.service_id === 'custom' || brand === 'business') && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">{brand === 'business' ? 'Service' : 'Custom Name'}</label>
                        <input className="form-control" value={item.service_name} onChange={e => updateLine(idx, 'service_name', e.target.value)} placeholder={brand === 'business' ? 'e.g. AI Opportunity Assessment' : 'e.g. ChatGPT Setup'} />
                      </div>
                    )}

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Description (optional)</label>
                      <input className="form-control" value={item.description} onChange={e => updateLine(idx, 'description', e.target.value)} placeholder="Add detail…" />
                    </div>

                    {/* Fix: was className="line-item-fields" which doesn't exist in CSS — correct class is line-item-inputs */}
                    <div className="line-item-inputs">
                      {item.service_id === 'group-workshop' ? (
                        <>
                          <NumInput label="People" value={item.people} min="1" step="1" style={{ width: 80 }}
                            onChange={e => updateLine(idx, 'people', e.target.value === '' ? '' : parseInt(e.target.value))} />
                          <NumInput label="Sessions" value={item.quantity} min="1" step="1" style={{ width: 80 }}
                            onChange={e => updateLine(idx, 'quantity', e.target.value === '' ? '' : parseInt(e.target.value))} />
                          <NumInput label="Rate/Person" value={item.rate} min="0" step="0.01" style={{ width: 100 }}
                            onChange={e => updateLine(idx, 'rate', e.target.value === '' ? '' : parseFloat(e.target.value))} />
                        </>
                      ) : (
                        <>
                          <NumInput label="Qty / Hrs" value={item.quantity} min={brand === 'business' ? '0.25' : '0.5'} step={brand === 'business' ? '0.25' : '0.5'} style={{ width: 80 }}
                            onChange={e => updateLine(idx, 'quantity', e.target.value === '' ? '' : parseFloat(e.target.value))} />
                          <NumInput label="Rate (CAD)" value={item.rate} min="0" step="0.01" style={{ width: 100 }}
                            onChange={e => updateLine(idx, 'rate', e.target.value === '' ? '' : parseFloat(e.target.value))} />
                        </>
                      )}
                      <button type="button" className="btn btn-danger btn-icon btn-sm" style={{ alignSelf: 'flex-end' }}
                        onClick={() => removeLine(idx)} disabled={lineItems.length === 1}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    </div>

                    {/* Fix: was className="line-item-amount" which has no CSS rule — use inline style */}
                    {lineTotal(item) > 0 && (
                      <div style={{ fontSize: 13, color: 'var(--muted)', textAlign: 'right', marginTop: 4 }}>
                        {item.service_id === 'group-workshop'
                          ? `${item.people || 1} × ${item.quantity || 1} × ${formatCAD(item.rate || 0)} = `
                          : `${item.quantity || 1} × ${formatCAD(item.rate || 0)} = `}
                        <strong style={{ color: 'var(--navy)' }}>{formatCAD(lineTotal(item))}</strong>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 10, width: '100%' }} onClick={addLine}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Service Line
              </button>
            </div>
          </div>

          {/* Discount & Totals */}
          <div className="card" style={{ marginBottom: 12 }}>
            <div className="card-header"><h2>Discount & Totals</h2></div>
            <div className="card-body">
              <div className="form-group">
                <label className="form-label">Discount</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <select className="form-control" style={{ flex: 1 }} value={discountType} onChange={e => setDiscountType(e.target.value)}>
                    <option value="none">No Discount</option>
                    <option value="amount">$ Fixed Amount</option>
                    <option value="percent">% Percentage</option>
                  </select>
                  {discountType !== 'none' && (
                    <NumInput value={discountValue} step="0.01" style={{ width: 100 }}
                      onChange={e => setDiscountValue(e.target.value)} />
                  )}
                </div>
              </div>

              <div className="toggle-row" style={{ marginBottom: 0 }}>
                <label className="toggle">
                  <input type="checkbox" checked={gstEnabled} onChange={e => setGstEnabled(e.target.checked)} />
                  <span className="toggle-slider" />
                </label>
                <span><strong>Include {taxLabel}{province ? ` (${taxRate}%)` : ''}</strong>{!province && ' — Select province first'}</span>
              </div>
              {gstEnabled && (storedNumbers.gst || activeFor(taxSettings, brand)) && (
                <div className="toggle-row" style={{ marginTop: 10, marginBottom: 0 }}>
                  <label className="toggle">
                    <input type="checkbox" checked={showNumbers} onChange={e => setShowNumbers(e.target.checked)} />
                    <span className="toggle-slider" />
                  </label>
                  <span>Show my tax numbers on this invoice</span>
                </div>
              )}

              <div className="form-totals">
                <div className="form-totals-row"><span>Subtotal</span><span>{formatCAD(totals.subtotal)}</span></div>
                {totals.discountAmount > 0 && (
                  <div className="form-totals-row discount"><span>Discount</span><span>-{formatCAD(totals.discountAmount)}</span></div>
                )}
                {gstEnabled && (
                  <div className="form-totals-row"><span>{taxLabel} ({taxRate}%)</span><span>{formatCAD(totals.gstAmount)}</span></div>
                )}
                <div className="form-totals-row total"><span>Total Due</span><span>{formatCAD(totals.total)}</span></div>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-header"><h2>Notes</h2></div>
            <div className="card-body">
              <div className="autocomplete-wrapper">
                <textarea
                  className="form-control"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="e.g. Referral discount applied. Thanks for your business!"
                />
                <NotesSuggest
                  value={notes}
                  suggestions={notesSuggestions}
                  onSelect={setNotes}
                />
              </div>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', fontSize: 16, padding: '14px' }} disabled={saving}>
            {saving ? 'Saving…' : isEditing ? 'Update Invoice' : 'Create Invoice'}
          </button>
        </form>
      </div>

      <div className="sticky-totals">
        <div>
          <div className="sticky-totals-label">Total Due (CAD)</div>
          {totals.discountAmount > 0 && (
            <div className="sticky-totals-breakdown">Subtotal {formatCAD(totals.subtotal)} · Discount -{formatCAD(totals.discountAmount)}</div>
          )}
        </div>
        <div className="sticky-totals-amount">{formatCAD(totals.total)}</div>
      </div>
    </div>
  )
}

function NotesSuggest({ value, suggestions, onSelect }) {
  const [show, setShow] = useState(false)
  const [filtered, setFiltered] = useState([])

  useEffect(() => {
    if (value && value.length > 2) {
      const matches = suggestions.filter(s =>
        s && s.toLowerCase().includes(value.toLowerCase()) && s !== value
      )
      setFiltered(matches.slice(0, 5))
      setShow(matches.length > 0)
    } else {
      setShow(false)
    }
  }, [value, suggestions])

  if (!show) return null

  return (
    <div className="autocomplete-list" style={{ top: '100%' }}>
      {filtered.map((item, i) => (
        <div
          key={i}
          className="autocomplete-item"
          onMouseDown={() => { onSelect(item); setShow(false) }}
          style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {item}
        </div>
      ))}
    </div>
  )
}
