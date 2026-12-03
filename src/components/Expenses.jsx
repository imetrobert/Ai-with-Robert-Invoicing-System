import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import Navbar from './Navbar'
import { formatCAD, getTaxBreakdown, todayET } from '../lib/invoiceUtils'
import { collectedByAgency } from '../lib/remittances'
import { downloadCsv } from '../lib/accountantExport'
import {
  CATEGORIES, categoryOf, splitTotal, expenseProblem, lineAmounts, yearSummary, inYear, vehiclePercent, buildExpensesCsv,
} from '../lib/expenses'

// Shrink a phone photo to about 1600px JPEG so it stays well under the 5 MB limit and the free storage lasts.
async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.8))
    return blob || file
  } catch { return file }
}

const BLANK = () => ({
  spent_on: todayET(), vendor: '', description: '', category: 'office', brand: '', total: '', taxMode: 'qc',
  amount_before_tax: '', gst: '', qst: '', tax_recoverable: false, business_use_pct: '100', payment_method: '', notes: '',
})

export default function Expenses({ session }) {
  const [tab, setTab] = useState('expenses')           // expenses | mileage | year
  const [year, setYear] = useState(todayET().slice(0, 4))
  const [expenses, setExpenses] = useState([])
  const [trips, setTrips] = useState([])
  const [vehicle, setVehicle] = useState({})            // { [year]: total_km }
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState(BLANK())
  const [editId, setEditId] = useState(null)
  const [photo, setPhoto] = useState(null)
  const [saving, setSaving] = useState(false)
  const [trip, setTrip] = useState({ trip_on: todayET(), from_place: '', to_place: '', purpose: '', km: '' })
  const [km, setKm] = useState('')

  async function load() {
    setLoading(true); setError('')
    const [e, t, v, inv] = await Promise.all([
      supabase.from('expenses').select('*').order('spent_on', { ascending: false }),
      supabase.from('mileage_trips').select('*').order('trip_on', { ascending: false }),
      supabase.from('vehicle_years').select('*'),
      supabase.from('invoices').select('brand,province,gst_enabled,subtotal,discount_amount,gst_amount,status,service_date'),
    ])
    const err = e.error || t.error || v.error || inv.error
    if (err) setError(`${err.message} (has the 2026-12-03 expenses migration been run?)`)
    setExpenses(e.data || []); setTrips(t.data || [])
    setVehicle(Object.fromEntries((v.data || []).map(r => [r.year, r.total_km])))
    setInvoices(inv.data || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])
  useEffect(() => { setKm(vehicle[year] ?? '') }, [vehicle, year])

  const years = useMemo(() => {
    const s = new Set([todayET().slice(0, 4)])
    expenses.forEach(r => s.add(r.spent_on.slice(0, 4))); trips.forEach(r => s.add(r.trip_on.slice(0, 4)))
    return [...s].sort().reverse()
  }, [expenses, trips])

  const yExp = expenses.filter(r => inYear(r.spent_on, year))
  const yTrips = trips.filter(r => inYear(r.trip_on, year))
  const yInv = invoices.filter(i => inYear(i.service_date, year))
  const sum = useMemo(() => yearSummary({
    paidInvoices: yInv.filter(i => i.status === 'paid'),
    collected: collectedByAgency(yInv, getTaxBreakdown),
    expenses: yExp, trips: yTrips, totalKm: vehicle[year] || 0, breakdown: getTaxBreakdown,
  }), [invoices, expenses, trips, vehicle, year])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  // Typing the total paid fills price, GST and QST (still editable).
  function setTotal(v, mode = form.taxMode) {
    const s = splitTotal(v, mode)
    setForm(f => ({ ...f, total: v, taxMode: mode, amount_before_tax: v ? String(s.before) : '', gst: v ? String(s.gst) : '', qst: v ? String(s.qst) : '' }))
  }

  async function save(e) {
    e.preventDefault()
    const problem = expenseProblem(form)
    if (problem) { setError(problem); return }
    setSaving(true); setError('')
    let receipt_path
    if (photo) {
      const blob = await shrinkPhoto(photo)
      const path = `${form.spent_on.slice(0, 4)}/${crypto.randomUUID()}.jpg`
      const up = await supabase.storage.from('receipts').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) { setError('Photo not saved: ' + up.error.message); setSaving(false); return }
      receipt_path = path
    }
    const row = {
      spent_on: form.spent_on, vendor: form.vendor.trim(), description: form.description || null, category: form.category,
      brand: form.brand || null, amount_before_tax: parseFloat(form.amount_before_tax) || 0, gst: parseFloat(form.gst) || 0,
      qst: parseFloat(form.qst) || 0, tax_recoverable: !!form.tax_recoverable, business_use_pct: parseFloat(form.business_use_pct) || 100,
      payment_method: form.payment_method || null, notes: form.notes || null,
      ...(receipt_path ? { receipt_path } : {}),
    }
    const res = editId ? await supabase.from('expenses').update(row).eq('id', editId) : await supabase.from('expenses').insert(row)
    setSaving(false)
    if (res.error) { setError(res.error.message); return }
    setForm(BLANK()); setPhoto(null); setEditId(null); load()
  }

  function edit(r) {
    setEditId(r.id); setPhoto(null); setTab('expenses')
    setForm({ ...BLANK(), spent_on: r.spent_on, vendor: r.vendor, description: r.description || '', category: r.category, brand: r.brand || '',
      amount_before_tax: String(r.amount_before_tax), gst: String(r.gst), qst: String(r.qst), tax_recoverable: r.tax_recoverable,
      business_use_pct: String(r.business_use_pct), payment_method: r.payment_method || '', notes: r.notes || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  async function remove(r) {
    if (!window.confirm(`Delete ${r.vendor} (${r.spent_on})? This cannot be undone.`)) return
    if (r.receipt_path) await supabase.storage.from('receipts').remove([r.receipt_path])
    const { error: er } = await supabase.from('expenses').delete().eq('id', r.id)
    if (er) setError(er.message); else load()
  }
  async function viewReceipt(path) {
    const { data, error: er } = await supabase.storage.from('receipts').createSignedUrl(path, 120)
    if (er) setError(er.message); else window.open(data.signedUrl, '_blank')
  }

  async function addTrip(e) {
    e.preventDefault()
    if (!trip.purpose.trim() || !(parseFloat(trip.km) > 0)) { setError('Enter the purpose and the km driven.'); return }
    const { error: er } = await supabase.from('mileage_trips').insert({ ...trip, km: parseFloat(trip.km) })
    if (er) setError(er.message); else { setTrip({ ...trip, from_place: '', to_place: '', purpose: '', km: '' }); setError(''); load() }
  }
  async function removeTrip(t) {
    if (!window.confirm('Delete this trip?')) return
    const { error: er } = await supabase.from('mileage_trips').delete().eq('id', t.id)
    if (er) setError(er.message); else load()
  }
  async function saveKm() {
    const { error: er } = await supabase.from('vehicle_years').upsert({ year: parseInt(year, 10), total_km: parseFloat(km) || 0 })
    if (er) setError(er.message); else load()
  }

  const Tabs = (
    <div style={{ display: 'flex', gap: 8, margin: '12px 0', flexWrap: 'wrap' }}>
      {[['expenses', 'Expenses'], ['mileage', 'Mileage'], ['year', 'Year summary']].map(([id, label]) => (
        <button key={id} className={`btn ${tab === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(id)}>{label}</button>
      ))}
      <select className="form-control" style={{ width: 'auto' }} value={year} onChange={e => setYear(e.target.value)} aria-label="Year">
        {years.map(y => <option key={y}>{y}</option>)}
      </select>
    </div>
  )

  return (
    <>
      <Navbar session={session} />
      <div className="container main-content">
        <h1 style={{ marginTop: 16 }}>Business expenses</h1>
        <p style={{ color: 'var(--muted)' }}>For your yearly business tax return as a sole proprietor. This tracks and totals; it is not tax advice, so confirm with your accountant. Keep receipts 6 years.</p>
        {error && <div className="card" style={{ borderLeft: '4px solid #c0392b', padding: 12 }}>{error}</div>}
        {Tabs}
        {loading ? <p>Loading…</p> : tab === 'expenses' && (
          <>
            <form className="card" onSubmit={save} style={{ padding: 16 }}>
              <h2 style={{ marginTop: 0 }}>{editId ? 'Edit expense' : 'Add expense'}</h2>
              <div className="form-group"><label>Receipt photo (optional)</label>
                <input type="file" accept="image/*" capture="environment" className="form-control" onChange={e => setPhoto(e.target.files?.[0] || null)} />
                {photo && <small>{photo.name} will be attached</small>}</div>
              <div className="form-group"><label>Date</label><input type="date" className="form-control" value={form.spent_on} onChange={e => set('spent_on', e.target.value)} /></div>
              <div className="form-group"><label>Who you paid</label><input className="form-control" value={form.vendor} onChange={e => set('vendor', e.target.value)} /></div>
              <div className="form-group"><label>Category</label>
                <select className="form-control" value={form.category} onChange={e => set('category', e.target.value)}>
                  {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select></div>
              <div className="form-group"><label>Total paid (with tax)</label>
                <input inputMode="decimal" className="form-control" value={form.total} onChange={e => setTotal(e.target.value)} placeholder="e.g. 114.98 fills the three boxes below" />
                <label style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={form.taxMode === 'none'} onChange={e => setTotal(form.total, e.target.checked ? 'none' : 'qc')} /> No tax on this receipt</label></div>
              <div className="form-group"><label>Price before tax</label><input inputMode="decimal" className="form-control" value={form.amount_before_tax} onChange={e => set('amount_before_tax', e.target.value)} /></div>
              <div className="form-group"><label>GST paid</label><input inputMode="decimal" className="form-control" value={form.gst} onChange={e => set('gst', e.target.value)} /></div>
              <div className="form-group"><label>QST paid</label><input inputMode="decimal" className="form-control" value={form.qst} onChange={e => set('qst', e.target.value)} /></div>
              <label style={{ display: 'block', marginBottom: 12 }}><input type="checkbox" checked={form.tax_recoverable} onChange={e => set('tax_recoverable', e.target.checked)} /> I am registered for GST/QST: claim this tax back</label>
              <div className="form-group"><label>Business use % (100 unless shared with personal use)</label><input inputMode="decimal" className="form-control" value={form.business_use_pct} onChange={e => set('business_use_pct', e.target.value)} /></div>
              <div className="form-group"><label>Which business</label>
                <select className="form-control" value={form.brand} onChange={e => set('brand', e.target.value)}>
                  <option value="">Both / shared</option><option value="seniors">Seniors</option><option value="business">Business</option></select></div>
              <div className="form-group"><label>Note</label><input className="form-control" value={form.description} onChange={e => set('description', e.target.value)} /></div>
              <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editId ? 'Save changes' : 'Add expense'}</button>
              {editId && <button type="button" className="btn btn-ghost" style={{ marginLeft: 8 }} onClick={() => { setEditId(null); setForm(BLANK()) }}>Cancel</button>}
            </form>
            <h2>{year}: {yExp.length} expenses</h2>
            {yExp.length === 0 && <p>Nothing recorded for {year} yet.</p>}
            {yExp.map(r => {
              const a = lineAmounts(r, sum.vehiclePct)
              return (
                <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
                  <strong>{r.vendor}</strong> · {r.spent_on}<br />
                  {categoryOf(r.category)?.label} · paid {formatCAD(a.paid)} · {a.capital ? 'capital (accountant decides)' : `counts ${formatCAD(a.cost)}`}
                  {!r.receipt_path && <span style={{ color: '#b9561b' }}> · no receipt photo</span>}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {r.receipt_path && <button className="btn btn-ghost btn-sm" onClick={() => viewReceipt(r.receipt_path)}>View receipt</button>}
                    <button className="btn btn-ghost btn-sm" onClick={() => edit(r)}>Edit</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => remove(r)}>Delete</button>
                  </div>
                </div>
              )
            })}
          </>
        )}
        {!loading && tab === 'mileage' && (
          <>
            <div className="card" style={{ padding: 16 }}>
              <h2 style={{ marginTop: 0 }}>Kilometres driven in {year} (all driving)</h2>
              <p style={{ color: 'var(--muted)' }}>Read the odometer on Jan 1 and Dec 31 and enter the difference. Your business share of car costs = business km ÷ this number.</p>
              <input inputMode="decimal" className="form-control" value={km} onChange={e => setKm(e.target.value)} aria-label="Total km" />
              <button className="btn btn-primary" style={{ marginTop: 8 }} onClick={saveKm}>Save total km</button>
            </div>
            <form className="card" onSubmit={addTrip} style={{ padding: 16, marginTop: 12 }}>
              <h2 style={{ marginTop: 0 }}>Add a business trip</h2>
              <div className="form-group"><label>Date</label><input type="date" className="form-control" value={trip.trip_on} onChange={e => setTrip({ ...trip, trip_on: e.target.value })} /></div>
              <div className="form-group"><label>From</label><input className="form-control" value={trip.from_place} onChange={e => setTrip({ ...trip, from_place: e.target.value })} /></div>
              <div className="form-group"><label>To</label><input className="form-control" value={trip.to_place} onChange={e => setTrip({ ...trip, to_place: e.target.value })} /></div>
              <div className="form-group"><label>Purpose (client or reason)</label><input className="form-control" value={trip.purpose} onChange={e => setTrip({ ...trip, purpose: e.target.value })} /></div>
              <div className="form-group"><label>Km (round trip)</label><input inputMode="decimal" className="form-control" value={trip.km} onChange={e => setTrip({ ...trip, km: e.target.value })} /></div>
              <button className="btn btn-primary">Add trip</button>
            </form>
            <h2>{year}: {sum.businessKm} business km{sum.vehiclePct !== null && ` (${sum.vehiclePct}% of ${sum.totalKm} km)`}</h2>
            {yTrips.map(t => (
              <div key={t.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
                {t.trip_on} · {t.km} km · {t.purpose}<br /><small>{t.from_place} → {t.to_place}</small>
                <div><button className="btn btn-ghost btn-sm" onClick={() => removeTrip(t)}>Delete</button></div>
              </div>
            ))}
          </>
        )}
        {!loading && tab === 'year' && (
          <div className="card" style={{ padding: 16 }}>
            <h2 style={{ marginTop: 0 }}>{year} at a glance</h2>
            <p>Revenue before tax (paid invoices): <strong>{formatCAD(sum.revenue)}</strong></p>
            <p>Deductible expenses: <strong>{formatCAD(sum.expenses.deductible)}</strong></p>
            <p>Net business income: <strong>{formatCAD(sum.netIncome)}</strong></p>
            {sum.expenses.capital > 0 && <p>Equipment bought (capital, accountant decides): {formatCAD(sum.expenses.capital)}</p>}
            <h3>GST / QST</h3>
            <p>GST collected {formatCAD(sum.collected.cra)} − claimed back {formatCAD(sum.expenses.itcGst)} = <strong>{formatCAD(sum.gstNet)}</strong> {sum.gstNet >= 0 ? 'owed' : 'refund'}</p>
            <p>QST collected {formatCAD(sum.collected.rq)} − claimed back {formatCAD(sum.expenses.itcQst)} = <strong>{formatCAD(sum.qstNet)}</strong> {sum.qstNet >= 0 ? 'owed' : 'refund'}</p>
            {sum.needsVehicleKm && <p style={{ color: '#b9561b' }}>You have car costs but no total km for {year}. Add it on the Mileage tab or the car costs count in full.</p>}
            {sum.expenses.noReceipt > 0 && <p style={{ color: '#b9561b' }}>{sum.expenses.noReceipt} expense(s) have no receipt photo.</p>}
            <h3>By category</h3>
            {CATEGORIES.filter(c => sum.expenses.byCategory[c.id]).map(c => (
              <p key={c.id}>{c.label} (line {c.line}): {formatCAD(sum.expenses.byCategory[c.id].deductible)}</p>
            ))}
            <button className="btn btn-primary" onClick={() => downloadCsv(buildExpensesCsv(sum, yExp, yTrips, year), `business-year-${year}.csv`)}>Download CSV for accountant</button>
          </div>
        )}
      </div>
    </>
  )
}
