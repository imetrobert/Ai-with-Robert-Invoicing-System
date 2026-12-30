import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Navbar from './Navbar'
import { fetchTaxSettings, saveTaxSettings, NO_TAX_SETTINGS } from '../lib/taxSettings'
import { cadenceText, parseCadence } from '../lib/reminderRules.js'
import { fetchReminderCadence, saveReminderCadence } from '../lib/reminders'

const SETS = [
  { key: 'shared',   title: 'Both brands' },
  { key: 'seniors',  title: 'AI With Robert, Seniors' },
  { key: 'business', title: 'AI With Robert, Business' },
]

// Where the GST/HST and QST registration numbers are typed, who they apply to, and whether they print on invoices.
export default function TaxSettings({ session }) {
  const [loading, setLoading] = useState(true)
  const [s, setS] = useState(NO_TAX_SETTINGS)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: true })

  const [cadence, setCadence] = useState('3, 10, 20')
  const [cadenceBad, setCadenceBad] = useState(false)
  useEffect(() => {
    fetchTaxSettings().then(v => { setS(v); setLoading(false) })
    fetchReminderCadence().then(d => setCadence(cadenceText(d)))
  }, [])

  const setNum = (k, f) => e => setS({ ...s, nums: { ...s.nums, [k]: { ...s.nums[k], [f]: e.target.value } } })

  async function save(e) {
    e.preventDefault()
    setSaving(true); setMsg({ text: '', ok: true })
    const { error } = await saveTaxSettings(s)
    if (!error) {
      const r = await saveReminderCadence(parseCadence(cadence))
      setSaving(false)
      if (r.error) { setMsg({ text: 'Tax settings saved, but the reminder timing was not: ' + r.error, ok: false }); return }
    } else {
      setSaving(false)
    }
    setMsg(error ? { text: error, ok: false } : { text: 'Saved. New invoices will use these settings.', ok: true })
  }

  const shown = s.shared ? [SETS[0]] : [SETS[1], SETS[2]]

  return (
    <>
      <Navbar session={session} />
      <div className="container" style={{ maxWidth: 640, paddingTop: 32, paddingBottom: 64 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--navy)', margin: 0 }}>Tax settings</h1>
        <p style={{ margin: '4px 0 20px', color: '#64748b', fontSize: 14 }}>
          Until you turn tax on, no tax is charged and no number is printed. You can store your numbers first and turn tax on later.
        </p>
        <Link to="/profiles" className="btn btn-navy" style={{ display: 'block', textAlign: 'center', marginBottom: 16 }}>Business profiles, NEQ and address →</Link>
        <Link to="/clients" className="btn btn-navy" style={{ display: 'block', textAlign: 'center', marginBottom: 16 }}>Clients, their rates and phone calls →</Link>
        {loading ? <div className="spinner" /> : (
          <form onSubmit={save} className="card" style={{ padding: 20 }}>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 600, marginBottom: 12 }}>
              <input type="checkbox" checked={s.registered} onChange={e => setS({ ...s, registered: e.target.checked })} />
              I am registered and charge GST/QST
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 600, marginBottom: 16 }}>
              <input type="checkbox" checked={s.show} onChange={e => setS({ ...s, show: e.target.checked })} />
              Show my tax numbers on invoices (PDF, client page, email)
            </label>

            <div style={{ marginBottom: 12, fontWeight: 600 }}>Do both brands use the same numbers?</div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <input type="radio" name="shared" checked={s.shared} onChange={() => setS({ ...s, shared: true })} />
              Yes, one set of numbers for Seniors and Business
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
              <input type="radio" name="shared" checked={!s.shared} onChange={() => setS({ ...s, shared: false })} />
              No, each brand has its own numbers
            </label>

            {shown.map(x => (
              <div key={x.key} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12, marginBottom: 12 }}>
                <strong>{x.title}</strong>
                <div className="form-group">
                  <label className="form-label">GST/HST number (CRA)</label>
                  <input className="form-control" value={s.nums[x.key].gst} onChange={setNum(x.key, 'gst')} placeholder="123456789 RT0001" autoComplete="off" />
                </div>
                <div className="form-group">
                  <label className="form-label">QST number (Revenu Québec)</label>
                  <input className="form-control" value={s.nums[x.key].qst} onChange={setNum(x.key, 'qst')} placeholder="1234567890 TQ0001" autoComplete="off" />
                </div>
              </div>
            ))}

            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12, marginBottom: 12 }}>
              <strong>Payment reminders</strong>
              <div className="form-group" style={{ marginTop: 8 }}>
                <label className="form-label">Days past due for each reminder</label>
                <input
                  className="form-control"
                  value={cadence}
                  onChange={e => { setCadence(e.target.value); setCadenceBad(parseCadence(e.target.value).join(', ') !== e.target.value.replace(/\s+/g, ' ').trim()) }}
                  placeholder="3, 10, 20"
                  inputMode="numeric"
                  autoComplete="off"
                />
                <div style={{ fontSize: 13, color: cadenceBad ? '#b91c1c' : '#64748b', marginTop: 4 }}>
                  {cadenceBad
                    ? 'Type the days as numbers separated by commas, for example 3, 10, 20. Anything else is ignored.'
                    : `The dashboard lists an invoice when it reaches each of these days. Saving keeps: ${cadenceText(cadence)}.`}
                </div>
              </div>
            </div>

            <p style={{ fontSize: 15, color: '#64748b' }}>
              With tax on, new invoices charge GST/HST (and QST in Quebec) by default. On each invoice you can still switch tax off, or hide the
              numbers. A copy of the numbers is kept on each invoice that charges tax, so changing them here never alters invoices already made.
              If you are registered for GST/HST only, leave QST blank. The numbers for each set stay saved when you switch between "same" and "own".
            </p>
            {msg.text && <p style={{ color: msg.ok ? '#15803d' : '#b91c1c', fontWeight: 600 }}>{msg.text}</p>}
            <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <p style={{ marginTop: 16, fontSize: 15 }}><Link to="/tax-remittances">Record tax you paid to CRA / Revenu Québec →</Link></p>
          </form>
        )}
      </div>
    </>
  )
}
