// Payment reminder cadence (2026-12-30). Pure rules, no database access, so they can be tested.
// A reminder stage is one day count in the cadence: with 3, 10, 20 an invoice 12 days late is at stage 2.
import { balanceDue } from './payments.js'

export const DEFAULT_CADENCE = [3, 10, 20]

export function parseCadence(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[^0-9]+/)
  const days = [...new Set(raw.map(n => parseInt(n, 10)).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b)
  return days.length ? days : DEFAULT_CADENCE
}

export const cadenceText = value => parseCadence(value).join(', ')

// How many cadence days the invoice has passed (0 = not late enough for a first reminder).
export function stageFor(daysLate, cadence) {
  if (!(Number(daysLate) > 0)) return 0
  return parseCadence(cadence).filter(d => d <= Number(daysLate)).length
}

// The app's dates are Montreal dates; a reminder timestamp is UTC. Compare them as Montreal dates.
const ET_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' })
export function etDate(iso) {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? ET_DATE.format(d) : ''
}
export function daysBetween(fromDate, toDate) {
  const a = new Date(fromDate + 'T12:00:00Z').getTime()
  const b = new Date(toDate + 'T12:00:00Z').getTime()
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.round((b - a) / 86400000)
}

// The stage already reminded. reminder_count is used when the column exists; otherwise the last
// reminder date is read against the due date, so the section still works before the SQL step is run.
export function remindedStage(inv, cadence) {
  const count = Number(inv?.reminder_count)
  if (Number.isFinite(count) && count >= 0 && inv?.reminder_count !== null && inv?.reminder_count !== undefined) return count
  if (!inv?.reminded_at || !inv?.due_date) return 0
  return stageFor(daysBetween(inv.due_date, etDate(inv.reminded_at)), cadence)
}

// Every invoice that should show in the "Reminders due" section right now.
export function dueReminders(invoices, cadence, daysOverdue) {
  return (invoices || [])
    .filter(inv => inv && inv.status === 'sent' && inv.due_date && balanceDue(inv) > 0)
    .map(inv => {
      const daysLate = daysOverdue(inv)
      return { inv, daysLate, stage: stageFor(daysLate, cadence), done: remindedStage(inv, cadence) }
    })
    .filter(r => r.stage > 0 && r.stage > r.done)
    .sort((a, b) => b.daysLate - a.daysLate)
}

// One line for an invoice: "Reminder 2 of 3 · last sent 12 Dec" or "Reminder 1 of 3 due".
export function reminderLabel(inv, cadence, formatDate) {
  const days = parseCadence(cadence)
  const stage = Math.min(remindedStage(inv, cadence), days.length)
  if (!stage) return `${days.length} reminders set: first at ${days[0]} days`
  const when = inv?.reminded_at && formatDate ? formatDate(inv.reminded_at) : ''
  return `Reminder ${stage} of ${days.length}` + (when ? ` · last sent ${when}` : '')
}
