import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Navbar from './Navbar'
import { LANGS, t } from '../lib/i18n'
import { getServices, catalogText, localizeLines, EXTRA_SERVICES } from '../lib/services'
import { fetchClients as fetchClientBook, findClient, priceLine, pricePhoneLine, stripPricing, withStandard, callLine, unbilledTally, isCustomKey, customName, lineKey, isExpired, PHONE_FIRST_KEY, PHONE_NEXT_KEY } from '../lib/clients'
import { savingsOf, totalSavings } from '../lib/savings'
import { fetchProfiles } from '../lib/profiles'
import { pickProfile, taxStatus } from '../lib/issuer'
import { taxNumbersProblem } from '../lib/taxNumbers'
import LeadImport, { suggestServiceIds } from './LeadImport'
import { usualServiceLines } from '../lib/usualServices'
import { BRANDS, BRAND_LIST, DEFAULT_BRAND, brandOf } from '../lib/brands'
import { nextMonthly } from '../lib/recurring'
import { setBrandTheme } from '../lib/brandTheme'
import { fetchTaxSettings, NO_TAX_SETTINGS } from '../lib/taxSettings'
import { generateInvoiceNumber, calculateTotals, formatCAD, getProvinceTaxLabel, getProvinceTaxRate, CANADIAN_PROVINCES, PAYMENT_TERMS, DEFAULT_TERMS_DAYS, addDays, todayET } from '../lib/invoiceUtils'

// Business lines are open-ended (service name + description + qty x rate), so they
// are stored as 'custom' lines — the same shape Seniors already uses for its
// "Custom Service" option, which every total/PDF/email path already handles.
const EMPTY_LINE = (brand = DEFAULT_BRAND) => ({
  _id: Math.random().toString(36).slice(2),
  service_id: brand !== 'seniors' ? 'custom' : '', service_name: '', description: '',
  quantity: 1, people: 1, rate: 0,
})

const BRAND_KEY = 'invoiceBrand'
// Only these are remembered and reused. Hub is used only when picked for the invoice itself.
const REMEMBERED_BRANDS = ['seniors', 'business']
function initialBrand(searchParams) {
  const q = searchParams.get('brand')
  if (BRANDS[q]) return q
  try {
    const saved = localStorage.getItem(BRAND_KEY)
    if (REMEMBERED_BRANDS.includes(saved)) return saved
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
  const [serviceDate, setServiceDate] = useState(() => todayET())
  const [lineItems, setLineItems] = useState(() => [EMPTY_LINE(id ? DEFAULT_BRAND : initialBrand(searchParams))])
  const [discountType, setDiscountType] = useState('none')
  const [discountValue, setDiscountValue] = useState('')
  const [gstEnabled, setGstEnabled] = useState(false)
  const [taxSettings, setTaxSettings] = useState(NO_TAX_SETTINGS)
  const [taxLoaded, setTaxLoaded] = useState(false)
  const [book, setBook] = useState(null)              // business profiles; null while loading
  const [clientBook, setClientBook] = useState(null)  // clients and their rates; null while loading
  const [loadedClientId, setLoadedClientId] = useState(null)
  const [choiceId, setChoiceId] = useState(null)      // the profile picked by hand, or the one saved on the invoice
  const [locked, setLocked] = useState(false)         // an issued invoice keeps its sender, language and numbers
  const brandTouched = useRef(false)
  const wantedBrand = useRef(brand)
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
      setTaxLoaded(!s.failed)
      if (s.failed) setError('Could not load the tax settings. Reload the page before saving.')
      if (!id && !searchParams.get('from')) setShowNumbers(s.show)
    })
    fetchClientBook().then(b => {
      setClientBook(b)
      if (b.error) setError('Could not load client rates (' + b.error + '). Reload the page before saving.')
    })
    fetchProfiles().then(b => {
      setBook(b)
      if (b.error) setError('Could not load business profiles (' + b.error + '). Reload the page before saving.')
    })
    if (isEditing) loadInvoice()
    else if (searchParams.get('from')) copyFrom(searchParams.get('from'), searchParams.get('repeat') === '1')
  }, [id])

  // Who this invoice is from. New invoices follow the business chosen (its default profile); a saved invoice
  // keeps what it has until another profile is picked by hand. null = no profile (the look used before profiles).
  const profiles = book?.profiles || []
  const chosen = profiles.find(p => p.id === choiceId && p.brand === brand && (p.active || isEditing))
  const profile = chosen || (isEditing ? null : pickProfile(profiles, brand))
  const entity = (book?.entities || []).find(e => (profile ? e.id === profile.entity_id : e.is_primary))
  const tax = taxStatus({ entity, taxSettings, brandId: brand })
  const taxOnByDefault = !!(tax.registered && tax.nums.gst && !taxNumbersProblem(tax.nums))
  const taxMustBeOff = !locked && !tax.registered   // small supplier: GST/QST is neither charged nor shown

  // A new invoice starts on the default profile, unless the address bar asked for a business.
  useEffect(() => {
    if (isEditing || !book || brandTouched.current) return
    if (['brand', 'from', 'client', 'lead_name', 'lead_email', 'quote'].some(k => searchParams.get(k))) return
    const def = pickProfile(book.profiles)
    if (def && REMEMBERED_BRANDS.includes(def.brand)) changeBrand(def.brand, false)
  }, [book])

  // The hub exists only as a profile: a remembered or typed "hub" falls back when none is active.
  useEffect(() => {
    if (!isEditing && book && brand === 'hub' && !pickProfile(book.profiles, 'hub')) changeBrand('seniors', false)
  }, [book, brand])

  // The app's colours follow the brand of the invoice being written or edited.
  useEffect(() => { setBrandTheme(brand) }, [brand])

  // New invoices start with tax on when registered for this brand (a copy keeps its source's choice).
  useEffect(() => {
    if (!isEditing && !searchParams.get('from')) setGstEnabled(taxOnByDefault)
  }, [taxOnByDefault, brand])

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
    wantedBrand.current = forBrand
    const { data } = await supabase.from('invoices').select('invoice_number')
    if (wantedBrand.current !== forBrand) return   // the business changed while loading
    setInvoiceNumber(generateInvoiceNumber((data || []).map(r => r.invoice_number), forBrand))
  }

  // Language is switched in one place so catalog wording follows it; hand-typed text never changes.
  function chooseLanguage(next) {
    if (locked) return
    setLanguage(next)
    setLineItems(prev => localizeLines(prev, next))
  }

  function chooseProfile(p, brandId) {
    brandTouched.current = true
    setChoiceId(p?.id || null)
    changeBrand(brandId)
  }

  function changeBrand(next, remember = true) {
    if (isEditing || next === brand) return
    setBrand(next)
    if (remember && REMEMBERED_BRANDS.includes(next)) { try { localStorage.setItem(BRAND_KEY, next) } catch (_) { /* storage unavailable */ } }
    // Nothing entered yet -> start the new brand with a clean first line.
    if (lineItems.every(l => !l.service_name)) setLineItems([EMPTY_LINE(next)])
    else if (next !== 'seniors') {
      setLineItems(prev => prev.map(l => (l.service_name || l.service_id ? l : { ...l, service_id: 'custom' })))
    }
  }

  async function loadInvoice() {
    const { data, error } = await supabase.from('invoices').select('*').eq('id', id).single()
    if (error || !data) { navigate('/'); return }
    setBrand(brandOf(data).id)
    setChoiceId(data.profile_id || null)
    setLoadedClientId(data.client_id || null)
    setLocked(!!(data.issuer_locked || data.emailed_at || (data.status && data.status !== 'draft')))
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

  // Which client this invoice is for, and every other saved invoice (allowances are counted from them).
  const client = findClient(clientBook?.clients, clientEmail)
  const history = (clientBook?.invoices || []).filter(i => i.id !== id)
  // Invoices plus the other lines on this form, so one allowance is not spent twice on the same invoice.
  const historyWith = others => client ? [...history, { client_id: client.id, service_date: serviceDate, services: others }] : history
  const repriceAll = (lines, who) => lines.reduce((done, line) => [...done, priceLine(line, who, historyWith(done), language, todayET())], [])

  // A client rate this line is not using, in one line, so a rate set for another name or service is visible.
  const rateHint = item => {
    const rows = (client?.rates || []).filter(r => r.active && !isExpired(r) && r.service_key !== PHONE_FIRST_KEY && r.service_key !== PHONE_NEXT_KEY)
    if (!rows.length || rows.some(r => r.service_key === lineKey(item))) return ''
    const label = k => isCustomKey(k) ? customName(k) : ([...getServices(brand), ...EXTRA_SERVICES].find(x => x.id === k)?.name || k)
    return `${client.name} has a client rate for ${rows.map(r => `${label(r.service_key)} ${formatCAD(Number(r.client_rate))}`).join(', ')}. A line uses it when it has that service, or that name on a Custom Service line.`
  }

  // A different client on the invoice: price the lines again. A saved invoice keeps its prices until
  // its email is changed, and an issued one is never repriced.
  const pricedFor = useRef(undefined)
  useEffect(() => {
    if (!clientBook?.available || loading) return
    const key = client?.id || ''
    if (pricedFor.current === key) return
    const firstLook = pricedFor.current === undefined
    pricedFor.current = key
    if ((isEditing && firstLook) || locked) return
    setLineItems(prev => repriceAll(prev, client))
  }, [clientBook, client?.id, loading])

  // Draft from the call log (#/invoice/new?client=<id>): one line per unbilled call, at its frozen price.
  const callsApplied = useRef(false)
  useEffect(() => {
    const wanted = searchParams.get('client')
    if (isEditing || callsApplied.current || !wanted || !clientBook?.available || !book) return
    const who = clientBook.clients.find(c => c.id === wanted)
    if (!who) return
    callsApplied.current = true
    brandTouched.current = true
    supabase.from('invoices').select('*').ilike('client_email', who.email).order('created_at', { ascending: false }).limit(1).then(({ data }) => {
      const last = data?.[0]
      const lang = last?.language === 'fr' ? 'fr' : 'en'
      // A client's earlier Hub invoice does not make this new one a Hub invoice.
      const lastBrand = last && REMEMBERED_BRANDS.includes(brandOf(last).id) ? brandOf(last).id : brand
      if (last) {
        changeBrand(lastBrand, false)
        setAddressLine1(last.address_line1 || '')
        setAddressLine2(last.address_line2 || '')
        setAddressCity(last.address_city || '')
        setAddressPostal(last.address_postal || '')
        setProvince(last.province || '')
      }
      setLanguage(lang)
      setClientName(who.name)
      setClientCompany(who.company || '')
      setClientEmail(who.email)
      const calls = unbilledTally(who).calls
      if (calls.length) setLineItems(calls.map(c => ({ ...EMPTY_LINE(lastBrand), ...callLine(c, who, lang) })))
    })
  }, [clientBook, book])

  // Duplicate (#/invoice/new?from=<id>) and the monthly copy (&repeat=1): same client, services, discount,
  // tax and notes; a new number, today's date (or the repeat date) and Draft. Payments are never copied.
  const repeatSource = useRef(null)
  async function copyFrom(fromId, isRepeat) {
    const { data } = await supabase.from('invoices').select('*').eq('id', fromId).single()
    if (!data) return
    leadApplied.current = true
    brandTouched.current = true
    setBrand(brandOf(data).id)
    setChoiceId(data.profile_id || null)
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
    const copied = (data.services || []).filter(s => !s.phone_call_id)   // logged calls are billed once only
    setLineItems(copied.length
      ? copied.map(s => ({ ...s, _id: Math.random().toString(36).slice(2), people: s.people || 1 }))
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
    const inLang = () => setLineItems(prev => localizeLines(prev, lead.language))
    const matches = rows.filter(r => (em && String(r.client_email || '').toLowerCase() === em) || (!em && r.client_name === name))
    if (matches.length) {
      importLead(lead, true)
      if (quoted) setLineItems(quoted)
      else prefillUsualServices(matches)
      inLang()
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
    if (quoted) { setLineItems(quoted); inLang() }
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
    const lang = l.language === 'fr' ? 'fr' : 'en'
    brandTouched.current = true
    if (target !== brand) changeBrand(target)
    setClientName(l.name || '')
    setClientCompany(target === 'business' ? (l.organization || '') : '')
    setClientEmail(l.email || '')
    chooseLanguage(lang)
    const ids = suggestServiceIds(l, target)
    const catalog = getServices(target)
    if (!skipLines && ids.length && lineItems.every(x => !x.service_name)) {
      setLineItems(ids.map(sid => {
        const svc = catalog.find(c => c.id === sid)
        return { ...EMPTY_LINE(target), service_id: sid, ...(svc ? catalogText(svc, lang) : {}), rate: svc?.rate || 0 }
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
    const lines = usual.map(u => ({ ...EMPTY_LINE(brand), ...u }))
    const who = findClient(clientBook?.clients, clientRows[0]?.client_email)
    setLineItems(who ? repriceAll(lines, who) : lines)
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
    if (!isEditing && c.language) chooseLanguage(c.language === 'fr' ? 'fr' : 'en')
    if (brand !== 'seniors' && c.client_company) setClientCompany(c.client_company)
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
    if (!isEditing && c.language) chooseLanguage(c.language === 'fr' ? 'fr' : 'en')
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
    const svc = [...getServices(brand), ...EXTRA_SERVICES].find(s => s.id === serviceId)
    setLineItems(prev => prev.map((item, i) => {
      if (i !== idx) return item
      const { phone_call_id, call_date, ...plain } = stripPricing(item)
      // Business "Custom": keep whatever has been typed, just mark it open-ended.
      if (!svc && brand !== 'seniors') return { ...plain, service_id: 'custom', rate: Math.max(0, item.rate || 0) }
      const line = {
        ...plain, service_id: serviceId,
        ...(svc ? catalogText(svc, language) : { service_name: '', description: '' }),
        rate: svc?.rate || 0, quantity: 1, people: 1,
      }
      return client && svc ? priceLine(line, client, historyWith(prev.filter((_, j) => j !== idx)), language, todayET()) : line
    }))
  }

  function updateLine(idx, field, value) {
    const v = (field === 'quantity' || field === 'people' || field === 'rate') && value === '' ? 0 : value
    setLineItems(prev => prev.map((item, i) => {
      if (i !== idx) return item
      if (field === 'quantity' || field === 'people') return withStandard({ ...item, [field]: v })
      const next = { ...item, [field]: v }
      // A Custom Service line takes the client's rate for that name as soon as the name is typed.
      if (field === 'service_name' && item.service_id === 'custom' && client) {
        return priceLine(next, client, historyWith(prev.filter((_, j) => j !== idx)), language, todayET())
      }
      return next
    }))
  }

  // Phone support: the minutes set the description (the breakdown) and the rate; quantity stays 1.
  function setCallMinutes(idx, value) {
    const minutes = parseInt(value, 10) || 0
    setLineItems(prev => prev.map((item, i) => i !== idx ? item
      : pricePhoneLine(item, minutes, client, historyWith(prev.filter((_, j) => j !== idx)), language, todayET())))
  }

  function addLine() { setLineItems(prev => [...prev, EMPTY_LINE(brand)]) }
  function removeLine(idx) {
    if (lineItems.length === 1) return
    setLineItems(prev => prev.filter((_, i) => i !== idx))
  }

  const chargeTax = gstEnabled && !taxMustBeOff
  const totals = calculateTotals(lineItems, discountType, parseFloat(discountValue) || 0, chargeTax, province)
  const taxLabel = getProvinceTaxLabel(province)
  const taxRate = getProvinceTaxRate(province)

  // Buttons under "Issued by": active profiles, plus the plain business where none is set up yet.
  // A saved invoice only offers senders that keep its number series.
  const activeProfiles = profiles.filter(p => p.active || p.id === profile?.id)
  let senderOptions = [
    ...activeProfiles.map(p => ({ profile: p, brand: p.brand })),
    ...BRAND_LIST.filter(b => !activeProfiles.some(p => p.brand === b.id)).map(b => ({ profile: null, brand: b.id })),
  ]
  if (isEditing) {
    senderOptions = activeProfiles.filter(p => p.brand === brand).map(p => ({ profile: p, brand }))
    if (!profile || !senderOptions.length) senderOptions.unshift({ profile: null, brand })
  }

  function lineTotal(item) {
    const people = item.service_id === 'group-workshop' ? (parseFloat(item.people) || 1) : 1
    return people * (parseFloat(item.quantity) || 1) * (parseFloat(item.rate) || 0)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!book || book.error || !taxLoaded) { setError('Business profiles or tax settings are not loaded yet. Reload the page and try again.'); return }
    if (!clientName.trim()) { setError('Client name is required.'); return }
    if (!clientBook || clientBook.error) { setError('Client rates are not loaded. Reload the page and try again.'); return }
    if (lineItems.every(l => !l.service_name)) { setError('Add at least one service.'); return }
    if (lineItems.some(l => l.service_id === 'credit' && l.rate && !l.service_name.trim())) { setError('Give the credit line a label.'); return }
    if (lineItems.some(l => l.service_id === 'phone-support' && !l.rate && !l.description)) { setError('Enter the length of the phone call in minutes.'); return }
    if (totals.subtotal < 0) { setError('The credit is larger than the charges. Lower the credit amount.'); return }
    setSaving(true); setError('')

    const payload = {
      invoice_number: invoiceNumber, brand, language, client_name: clientName.trim(),
      client_company: brand !== 'seniors' ? (clientCompany.trim() || null) : null,
      client_email: clientEmail.trim() || null, province: province || null,
      address_line1: addressLine1.trim() || null,
      address_line2: addressLine2.trim() || null,
      address_city: addressCity.trim() || null,
      address_postal: addressPostal.trim() || null,
      // Credit lines are saved last so they print under the services.
      service_date: serviceDate, services: lineItems.filter(l => l.service_name).sort((a, b) => (a.service_id === 'credit') - (b.service_id === 'credit')),
      discount_type: discountType,
      discount_value: discountType !== 'none' ? parseFloat(discountValue) || 0 : 0,
      discount_amount: totals.discountAmount, gst_enabled: chargeTax,
      gst_amount: totals.gstAmount, subtotal: totals.subtotal,
      total: totals.total, notes: notes.trim() || null, status,
      due_date: dueDate || null,
    }
    if (book.available && !locked) payload.profile_id = profile?.id || null
    if (clientBook.available && (client || loadedClientId)) payload.client_id = client?.id || null
    // Keep a copy of the registration numbers on invoices that charge tax. An issued invoice keeps the ones it
    // had; a draft or new one takes the sender's current numbers (never another legal entity's).
    if (chargeTax) {
      const mine = taxOnByDefault ? tax.nums : { gst: '', qst: '' }
      if (locked) {
        if (storedNumbers.gst || storedNumbers.qst) payload.show_tax_numbers = showNumbers
      } else {
        if (mine.gst || storedNumbers.gst) payload.gst_number = mine.gst || null
        if (mine.qst || storedNumbers.qst) payload.qst_number = mine.qst || null
        if (mine.gst || mine.qst) payload.show_tax_numbers = showNumbers
      }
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
    // Mark the logged calls on this invoice as billed; calls taken off it become unbilled again.
    if (clientBook.available) {
      const invoiceId = isEditing ? id : result.data?.id
      const callIds = payload.services.map(l => l.phone_call_id).filter(Boolean)
      let free = supabase.from('phone_calls').update({ invoice_id: null }).eq('invoice_id', invoiceId)
      if (callIds.length) free = free.not('id', 'in', `(${callIds.join(',')})`)
      const freed = isEditing ? await free : {}
      const billed = callIds.length ? await supabase.from('phone_calls').update({ invoice_id: invoiceId }).in('id', callIds) : {}
      if (freed.error || billed.error) window.alert('The invoice is saved, but the call log could not be updated: ' + (freed.error || billed.error).message)
    }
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
          <h1>{isEditing ? 'Edit Invoice' : 'New Invoice'} <span style={{ fontSize: 15, fontWeight: 700, color: brandOf(brand).accentText, marginLeft: 6 }}>· {brandOf(brand).label}</span></h1>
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
                <label className="form-label">Issued by</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {senderOptions.map(o => {
                    const b = BRANDS[o.brand]
                    const active = o.brand === brand && (o.profile?.id || null) === (profile?.id || null)
                    return (
                      <button
                        key={o.profile?.id || o.brand} type="button"
                        onClick={() => (isEditing ? setChoiceId(o.profile?.id || null) : chooseProfile(o.profile, o.brand))}
                        disabled={locked && !active}
                        aria-pressed={active}
                        style={{
                          flex: '1 1 130px', padding: '10px 8px', borderRadius: 8, fontSize: 14, fontWeight: 700,
                          cursor: locked ? 'default' : 'pointer',
                          border: `2px solid ${active ? b.accent : 'var(--border)'}`,
                          background: active ? b.tint : 'white',
                          color: active ? b.accentText : 'var(--muted)',
                          opacity: locked && !active ? 0.45 : 1,
                        }}
                      >
                        {o.profile ? o.profile.label : isEditing ? `${b.label} (no profile)` : b.label}
                      </button>
                    )
                  })}
                </div>
                {isEditing && <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>{locked
                  ? 'This invoice has been issued, so its sender and language stay as they were.'
                  : 'The number series cannot change on a saved invoice. You can pick another profile of the same kind.'}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">Invoice language</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {LANGS.map(l => {
                    const active = l.id === language
                    return (
                      <button
                        key={l.id} type="button"
                        onClick={() => chooseLanguage(l.id)}
                        disabled={locked && !active}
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
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>Sets the language of the PDF, email and client link. Your own service names, descriptions and notes stay as you type them.</div>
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

              {brand !== 'seniors' && (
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
                label={brand !== 'seniors' ? 'Contact Name' : 'Client Name'}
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
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>Terms count from today. Clear the date for no due date. A sent invoice shows as overdue the day after.</div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 4 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 12 }}>
                  Client Address <span style={{ color: 'var(--muted)', fontWeight: 400, textTransform: 'none', fontSize: 14 }}>(optional — selecting a client name above auto-fills these)</span>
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
                    {(brand === 'seniors' || getServices(brand).length > 0) && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">{brand !== 'seniors' ? 'Quick add' : 'Service'}</label>
                        <select className="form-control" value={item.service_id} onChange={e => handleServiceSelect(idx, e.target.value)}>
                          <option value="">{brand !== 'seniors' ? '— Custom (type below) —' : '— Select a service —'}</option>
                          {[...getServices(brand), ...EXTRA_SERVICES].map(s => (
                            <option key={s.id} value={s.id}>{s.pick || `${s.name} (${s.rate > 0 ? formatCAD(s.rate) + s.unitLabel : 'Free'})`}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {item.phone_call_id && (
                      <div style={{ fontSize: 14, color: 'var(--muted)' }}>From the call log, at the price set when the call was logged.</div>
                    )}
                    {item.service_id === 'phone-support' && !item.phone_call_id && (
                      <NumInput label="Call length (minutes)" value={parseInt(item.description, 10) || ''} min="1" step="1"
                        onChange={e => setCallMinutes(idx, e.target.value)} />
                    )}

                    {(item.service_id === 'custom' || item.service_id === 'credit' || brand !== 'seniors') && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">{brand !== 'seniors' ? 'Service' : 'Custom Name'}</label>
                        <input className="form-control" value={item.service_name} onChange={e => updateLine(idx, 'service_name', e.target.value)} placeholder={item.service_id === 'credit' ? 'e.g. Founding client credit' : brand !== 'seniors' ? 'e.g. AI Opportunity Assessment' : 'e.g. ChatGPT Setup'} />
                      </div>
                    )}

                    {item.service_id !== 'phone-support' && rateHint(item) && (
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{rateHint(item)}</div>
                    )}

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Description (optional)</label>
                      <input className="form-control" value={item.description} onChange={e => updateLine(idx, 'description', e.target.value)} placeholder="Add detail…" />
                    </div>

                    {/* Fix: was className="line-item-fields" which doesn't exist in CSS — correct class is line-item-inputs */}
                    <div className="line-item-inputs">
                      {item.service_id === 'credit' ? (
                        // Typed as a positive number (the iPhone keypad has no minus) and stored as negative.
                        <NumInput label="Credit amount (CAD)" value={item.rate ? Math.abs(item.rate) : ''} min="0" step="0.01" style={{ width: 140 }}
                          onChange={e => updateLine(idx, 'rate', -Math.abs(parseFloat(e.target.value) || 0) || 0)} />
                      ) : item.service_id === 'group-workshop' ? (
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
                          <NumInput label="Qty / Hrs" value={item.quantity} min={brand !== 'seniors' ? '0.25' : '0.5'} step={brand !== 'seniors' ? '0.25' : '0.5'} style={{ width: 80 }}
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
                    {lineTotal(item) !== 0 && (
                      <div style={{ fontSize: 15, color: 'var(--muted)', textAlign: 'right', marginTop: 4 }}>
                        {item.service_id === 'group-workshop'
                          ? `${item.people || 1} × ${item.quantity || 1} × ${formatCAD(item.rate || 0)} = `
                          : `${item.quantity || 1} × ${formatCAD(item.rate || 0)} = `}
                        <strong style={{ color: 'var(--navy)' }}>{formatCAD(lineTotal(item))}</strong>
                      </div>
                    )}
                    {savingsOf(item) && (
                      <div style={{ fontSize: 14, color: 'var(--success)', textAlign: 'right' }}>
                        {t(language, 'savingsNote', { regular: formatCAD(savingsOf(item).regular, language), rate: formatCAD(savingsOf(item).charged, language), saved: formatCAD(savingsOf(item).saved, language) })}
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
                  <input type="checkbox" checked={chargeTax} disabled={taxMustBeOff} onChange={e => setGstEnabled(e.target.checked)} />
                  <span className="toggle-slider" />
                </label>
                <span><strong>Include {taxLabel}{province ? ` (${taxRate}%)` : ''}</strong>{!province && ' — Select province first'}{taxMustBeOff && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Off: this sender is a small supplier (not registered). Change that in Settings when you register.</div>}</span>
              </div>
              {chargeTax && (storedNumbers.gst || taxOnByDefault) && (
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
                {chargeTax && (
                  <div className="form-totals-row"><span>{taxLabel} ({taxRate}%)</span><span>{formatCAD(totals.gstAmount)}</span></div>
                )}
                <div className="form-totals-row total"><span>Total Due</span><span>{formatCAD(totals.total)}</span></div>
                {totalSavings(lineItems) > 0 && (
                  <div className="form-totals-row discount"><span>Client savings this invoice</span><span>{formatCAD(totalSavings(lineItems))}</span></div>
                )}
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

          <button type="submit" className="btn btn-primary" style={{ width: '100%', fontSize: 16, padding: '14px' }} disabled={saving || !book || !taxLoaded || !clientBook}>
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
          style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {item}
        </div>
      ))}
    </div>
  )
}
