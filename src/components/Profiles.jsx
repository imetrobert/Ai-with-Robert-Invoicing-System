// Business Profiles (Settings): who your invoices are from. Real names, address, NEQ and notes are typed here and
// stored privately in the database. Nothing on this page is ever written into the code.
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Navbar from './Navbar'
import { BRANDS } from '../lib/brands'
import { DISPLAY_MODES, neqPending, neqProblem, activationProblems, legalNames } from '../lib/issuer'
import { fetchProfiles, saveEntity, saveProfile, fetchLegacyContact, saveLegacyContact } from '../lib/profiles'

const NEW_ENTITY = { label: '', owner_name: '', neq: '', address_line: '', city: '', province: 'QC', postal_code: '', country: 'CA', private_notes: '', filing_reference: '', tax_registered: false, gst_number: '', qst_number: '' }
const newProfile = entity => ({ entity_id: entity?.id || '', brand: 'seniors', label: '', operating_name: 'AI With Robert', legal_name_en: '', legal_name_fr: '', tagline_en: '', tagline_fr: '', footer_en: '', footer_fr: '', website: '', email: 'invoices@aiwithrobert.com', phone: '', display_mode: 'bilingual_stacked', active: false, is_default: false })

function Field({ label, value, onChange, hint, type = 'text', ...rest }) {
  return (
    <div className="form-group">
      <label className="form-label">{label}
        <input className="form-control" type={type} value={value || ''} onChange={e => onChange(e.target.value)} autoComplete="off" style={{ marginTop: 4 }} {...rest} />
      </label>
      {hint && <div style={{ fontSize: 14, color: 'var(--muted)' }}>{hint}</div>}
    </div>
  )
}

function Check({ label, checked, onChange, disabled }) {
  return (
    <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 600, marginBottom: 12 }}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

export default function Profiles({ session }) {
  const [book, setBook] = useState(null)
  const [legacy, setLegacy] = useState(null)
  const [edit, setEdit] = useState(null)     // { kind: 'entity' | 'profile', row }
  const [msg, setMsg] = useState({ text: '', ok: true })
  const [saving, setSaving] = useState(false)

  async function load() {
    const [b, l] = await Promise.all([fetchProfiles(), fetchLegacyContact()])
    setBook(b); setLegacy(l)
  }
  useEffect(() => { load() }, [])

  const set = key => value => setEdit(prev => ({ ...prev, row: { ...prev.row, [key]: value } }))
  const open = (kind, row) => { setMsg({ text: '', ok: true }); setEdit({ kind, row: { ...row } }); window.scrollTo(0, 0) }

  async function done(result, text) {
    setSaving(false)
    if (result.error) { setMsg({ text: result.error, ok: false }); return }
    await load()
    setEdit(null)
    setMsg({ text, ok: true })
  }

  async function submit(e) {
    e.preventDefault()
    const { kind, row } = edit
    if (kind === 'profile' && row.active) {
      const missing = activationProblems(row, book.entities.find(x => x.id === row.entity_id))
      if (missing.length) { setMsg({ text: `Before turning this profile on, fill in: ${missing.join(', ')}.`, ok: false }); return }
    }
    if (kind === 'profile' && !row.entity_id) { setMsg({ text: 'Choose who this profile belongs to.', ok: false }); return }
    setSaving(true)
    await done(kind === 'entity' ? await saveEntity(row) : await saveProfile(row), 'Saved. Issued invoices are not changed.')
  }

  async function submitLegacy(e) {
    e.preventDefault()
    if (legacy.locked && !window.confirm('Lock the address and phone for old invoices? They cannot be changed here afterwards.')) return
    setSaving(true)
    const result = await saveLegacyContact(legacy)
    setSaving(false)
    if (result.error) { setMsg({ text: result.error, ok: false }); return }
    await load()
    setMsg({ text: 'Saved for old invoices.', ok: true })
  }

  const row = edit?.row
  const wasLocked = legacy?.lockedOnLoad

  return (
    <>
      <Navbar session={session} />
      <div className="container" style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px 110px' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--navy)', margin: '0 0 4px' }}>Business profiles</h1>
        <p style={{ margin: '0 0 16px', color: 'var(--muted)', fontSize: 15 }}>Who your invoices are from. <Link to="/tax-settings">Tax settings</Link></p>
        {msg.text && <div className={`alert alert-${msg.ok ? 'success' : 'error'}`}>{msg.text}</div>}

        {!book ? <div className="spinner" /> : !book.available ? (
          <div className="alert alert-error">{book.error || 'The database step for business profiles has not been done yet.'}</div>
        ) : edit ? (
          <form onSubmit={submit} className="card" style={{ padding: 18 }}>
            {edit.kind === 'entity' ? <>
              <h2 style={{ fontSize: 18, marginTop: 0 }}>{row.is_primary ? 'My legal details' : 'Another legal entity'}</h2>
              <Field label="Short name (only you see it)" value={row.label} onChange={set('label')} required />
              <Field label="Legal owner name" value={row.owner_name} onChange={set('owner_name')} hint="Printed as Operated by / Exploitée par." />
              <Field label="NEQ (10 digits)" value={row.neq} onChange={set('neq')} inputMode="numeric"
                hint={neqProblem(row.neq) || (neqPending(row) ? 'NEQ pending: only you see this. Documents show nothing until you enter it.' : 'Format looks right. This does not prove it was issued.')} />
              <Field label="Street address" value={row.address_line} onChange={set('address_line')} />
              <Field label="City" value={row.city} onChange={set('city')} />
              <Field label="Province" value={row.province} onChange={set('province')} />
              <Field label="Postal code" value={row.postal_code} onChange={set('postal_code')} />
              <Field label="Country" value={row.country} onChange={set('country')} />
              <Field label="Private notes (never printed or sent)" value={row.private_notes} onChange={set('private_notes')} />
              <Field label="Filing or receipt reference (private)" value={row.filing_reference} onChange={set('filing_reference')} />
              {row.is_primary
                ? <p style={{ fontSize: 15, color: 'var(--muted)' }}>Your GST/QST registration stays on the Tax settings page.</p>
                : <>
                    <Check label="This entity is registered for GST/QST" checked={row.tax_registered} onChange={set('tax_registered')} />
                    {row.tax_registered && <>
                      <Field label="GST/HST number" value={row.gst_number} onChange={set('gst_number')} />
                      <Field label="QST number" value={row.qst_number} onChange={set('qst_number')} />
                    </>}
                  </>}
            </> : <>
              <h2 style={{ fontSize: 18, marginTop: 0 }}>{row.id ? 'Edit profile' : 'New profile'}</h2>
              <Field label="Button name (only you see it)" value={row.label} onChange={set('label')} required />
              <div className="form-group">
                <label className="form-label">Belongs to
                  <select className="form-control" value={row.entity_id} onChange={e => set('entity_id')(e.target.value)} style={{ marginTop: 4 }}>
                    <option value="">Choose…</option>
                    {book.entities.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                </label>
              </div>
              <div className="form-group">
                <label className="form-label">Look and number series
                  <select className="form-control" value={row.brand} disabled={!!row.id} onChange={e => set('brand')(e.target.value)} style={{ marginTop: 4 }}>
                    {Object.values(BRANDS).map(b => <option key={b.id} value={b.id}>{b.label} ({b.numberPrefix}…)</option>)}
                  </select>
                </label>
              </div>
              <Field label="Operating name" value={row.operating_name} onChange={set('operating_name')} />
              <Field label="Legal name, French" value={row.legal_name_fr} onChange={set('legal_name_fr')} hint="Leave both legal names blank to show only the operating name." />
              <Field label="Legal name, English" value={row.legal_name_en} onChange={set('legal_name_en')} />
              <div className="form-group">
                <label className="form-label">How the legal name shows
                  <select className="form-control" value={row.display_mode} onChange={e => set('display_mode')(e.target.value)} style={{ marginTop: 4 }}>
                    {DISPLAY_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </label>
                <div style={{ fontSize: 14, color: 'var(--muted)', whiteSpace: 'pre-line' }}>{legalNames(row).join('\n')}</div>
              </div>
              <Field label="Tagline, French" value={row.tagline_fr} onChange={set('tagline_fr')} />
              <Field label="Tagline, English" value={row.tagline_en} onChange={set('tagline_en')} />
              <Field label="Footer note, French" value={row.footer_fr} onChange={set('footer_fr')} />
              <Field label="Footer note, English" value={row.footer_en} onChange={set('footer_en')} />
              <Field label="Website" value={row.website} onChange={set('website')} />
              <Field label="Email on documents" type="email" value={row.email} onChange={set('email')} />
              <Field label="Phone on documents" type="tel" value={row.phone} onChange={set('phone')} />
              <Check label="Active (can be used on new invoices)" checked={row.active} onChange={v => setEdit(p => ({ ...p, row: { ...p.row, active: v, is_default: v && p.row.is_default } }))} />
              <Check label="Default for new invoices" checked={row.is_default} disabled={!row.active} onChange={set('is_default')} />
            </>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" disabled={saving} style={{ flex: 1 }}>{saving ? 'Saving…' : 'Save'}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
            </div>
          </form>
        ) : <>
          {book.entities.map(x => (
            <div key={x.id} className="card" style={{ padding: 16, marginBottom: 10 }}>
              <strong>{x.is_primary ? 'My legal details' : x.label}</strong>
              <div style={{ fontSize: 15, color: 'var(--muted)', margin: '4px 0 10px' }}>
                {x.owner_name || 'Owner name not entered'} · {neqPending(x) ? 'NEQ pending' : `NEQ ${x.neq}`} · {x.address_line ? 'address entered' : 'no address yet'}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => open('entity', x)}>Edit</button>
            </div>
          ))}
          <h2 style={{ fontSize: 18 }}>Profiles</h2>
          {book.profiles.map(p => (
            <div key={p.id} className="card" style={{ padding: 16, marginBottom: 10, borderLeft: `4px solid ${BRANDS[p.brand]?.accent}` }}>
              <strong>{p.label}</strong>
              <div style={{ fontSize: 15, color: 'var(--muted)', margin: '4px 0 10px' }}>
                {p.active ? 'Active' : 'Off'}{p.is_default ? ' · Default' : ''} · {BRANDS[p.brand]?.numberPrefix}…
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => open('profile', p)}>Edit</button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
            <button type="button" className="btn btn-navy btn-sm" onClick={() => open('profile', newProfile(book.entities.find(x => x.is_primary)))}>Add profile</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => open('entity', NEW_ENTITY)}>Add another legal entity</button>
          </div>

          {legacy && (
            <form onSubmit={submitLegacy} className="card" style={{ padding: 16 }}>
              <strong>Invoices made before profiles</strong>
              <p style={{ fontSize: 15, color: 'var(--muted)' }}>Type the address and phone they have always shown, check them, then lock.</p>
              <Field label="Address as printed" value={legacy.address} disabled={wasLocked} onChange={v => setLegacy({ ...legacy, address: v })} />
              <Field label="Phone as printed" value={legacy.phone} disabled={wasLocked} onChange={v => setLegacy({ ...legacy, phone: v })} />
              {wasLocked ? <p style={{ fontWeight: 600 }}>Locked.</p> : <>
                <Check label="Lock these permanently" checked={legacy.locked} onChange={v => setLegacy({ ...legacy, locked: v })} />
                <button className="btn btn-primary" disabled={saving}>Save</button>
              </>}
            </form>
          )}
        </>}
      </div>
    </>
  )
}
