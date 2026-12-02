// Partial payments (2026-12-02). invoice.payments = [{ date: 'YYYY-MM-DD', amount, method }].
// An invoice marked Paid with no payments recorded counts as fully paid (older invoices).
// Tested by scripts/check_payments.mjs.
const cents = n => Math.round((Number(n) || 0) * 100) / 100

export function paymentsOf(inv) {
  return Array.isArray(inv?.payments) ? inv.payments.filter(p => Number(p.amount) > 0) : []
}
export function amountPaid(inv) {
  // Marked Paid by hand (with or without payments recorded) means nothing is owed.
  if (inv?.status === 'paid') return cents(inv.total)
  const list = paymentsOf(inv)
  if (!list.length) return 0
  return cents(list.reduce((s, p) => s + Number(p.amount), 0))
}
export function balanceDue(inv) {
  return Math.max(0, cents((Number(inv?.total) || 0) - amountPaid(inv)))
}
// True when some money came in but not all: show "Amount paid" and "Balance due" lines.
export function isPartlyPaid(inv) {
  return paymentsOf(inv).length > 0 && balanceDue(inv) > 0
}
// The new payments list and status after recording one payment. Fully paid -> 'paid'.
export function withPayment(inv, { date, amount, method }) {
  const payments = [...paymentsOf(inv), { date, amount: cents(amount), method: (method || '').trim() || null }]
  const next = { ...inv, payments }
  const status = balanceDue(next) <= 0 ? 'paid' : (inv.status === 'draft' ? 'sent' : inv.status)
  return { payments, status }
}
export function withoutPayment(inv, index) {
  const payments = paymentsOf(inv).filter((_, i) => i !== index)
  const next = { ...inv, payments, status: inv.status === 'paid' ? 'sent' : inv.status }
  return { payments, status: balanceDue(next) <= 0 && payments.length ? 'paid' : next.status }
}
