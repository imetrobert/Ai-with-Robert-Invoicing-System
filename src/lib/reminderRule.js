// Which invoices get the one automatic reminder (2026-12-02). Used by the daily job
// (scripts/send-reminders.mjs) and tested by scripts/check_payments.mjs.
import { balanceDue } from './payments.js'

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

// Sent, has an email and a due date, still owes money, `days` or more past due, never auto-reminded,
// and not reminded by hand since it fell due.
export function needsAutoReminder(inv, today, days) {
  if (!inv || inv.status !== 'sent' || !inv.client_email || !inv.due_date) return false
  if (inv.auto_reminded_at) return false
  if (balanceDue(inv) <= 0) return false
  if (addDays(inv.due_date, days) > today) return false
  if (inv.reminded_at && inv.reminded_at.slice(0, 10) >= inv.due_date) return false
  return true
}
