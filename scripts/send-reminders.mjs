// Daily automatic payment reminders (workflow "Payment reminders", .github/workflows/payment-reminders.yml).
// Sends ONE reminder per unpaid invoice once it is N days past due, when the switch on the dashboard is on
// (table invoice_settings). Same email as the app's "Send reminder" button (src/lib/emailTemplate.js).
// Bundled by esbuild in the workflow, so the app's own files can be imported as they are.
//
// Secrets: VITE_SUPABASE_URL (already there), SUPABASE_SERVICE_ROLE_KEY, VITE_EMAILJS_SERVICE_ID,
// VITE_EMAILJS_TEMPLATE_ID, VITE_EMAILJS_PUBLIC_KEY (already there), EMAILJS_PRIVATE_KEY.
// DRY_RUN=true lists what would be sent and sends nothing.
import { buildInvoiceEmail } from '../src/lib/emailTemplate.js'
import { needsAutoReminder } from '../src/lib/reminderRule.js'

const env = process.env
const URL = env.VITE_SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY
const DRY = env.DRY_RUN === 'true'
const MAX_PER_RUN = 10 // protects the EmailJS monthly quota (200)

function fail(msg) { console.log('::error::' + msg); process.exit(1) }
if (!URL || !KEY) fail('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Add SUPABASE_SERVICE_ROLE_KEY under Settings, Secrets and variables, Actions (same secret key as the ETF and jobs repos).')

const db = async (path, opts = {}) => {
  const r = await fetch(`${URL}/rest/v1/${path}`, { ...opts, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } })
  if (r.status === 401 || r.status === 403) fail('Supabase rejected SUPABASE_SERVICE_ROLE_KEY (expired or rotated). Make a new secret key at https://supabase.com/dashboard/project/ipnajvgwtjrlecbqfwrh/settings/api-keys and update the repository secret.')
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
const settings = (await db('invoice_settings?id=eq.1&select=*'))[0]
if (!settings || !settings.auto_reminders) { console.log('Automatic reminders are off on the dashboard. Nothing sent.'); process.exit(0) }
const days = Number(settings.reminder_days) || 3

const invoices = await db('invoices?status=eq.sent&auto_reminded_at=is.null&due_date=not.is.null&select=*')
const due = invoices.filter(inv => needsAutoReminder(inv, today, days)).slice(0, MAX_PER_RUN)
console.log(`${today}: ${due.length} invoice(s) due for an automatic reminder (${days} day(s) after the due date).`)

let sent = 0
for (const inv of due) {
  const label = `${inv.invoice_number} (${inv.client_company || inv.client_name})`
  if (DRY) { console.log(`  would remind ${label}`); continue }
  if (!env.EMAILJS_PRIVATE_KEY) fail('Missing EMAILJS_PRIVATE_KEY. In EmailJS: Account, Security: copy the Private Key and turn on "Allow EmailJS API for non-browser applications"; then add it as a repository secret.')
  const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: env.VITE_EMAILJS_SERVICE_ID, template_id: env.VITE_EMAILJS_TEMPLATE_ID,
      user_id: env.VITE_EMAILJS_PUBLIC_KEY, accessToken: env.EMAILJS_PRIVATE_KEY,
      template_params: buildInvoiceEmail(inv, { reminder: true }),
    }),
  })
  if (!r.ok) { console.log(`::warning::Reminder for ${label} not sent: EmailJS ${r.status} ${await r.text()}`); continue }
  const now = new Date().toISOString()
  await db(`invoices?id=eq.${inv.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ reminded_at: now, auto_reminded_at: now, email_log: [...(inv.email_log || []), now] }) })
  await db('email_send_log', { method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ invoice_number: inv.invoice_number, brand: inv.brand, recipient: inv.client_email }) })
  console.log(`  reminded ${label}`)
  sent++
}
console.log(`Done: ${sent} reminder(s) sent${DRY ? ' (dry run)' : ''}.`)
