// Simple tax accounting: tax collected on invoices vs tax remitted to the CRA and Revenu Quebec.
// Pure functions (no browser or database) so scripts/check_remittances.mjs can test them.
//   cra = GST (and HST outside Quebec) owed to the Canada Revenue Agency
//   rq  = QST owed to Revenu Quebec
export const AGENCIES = {
  cra: { id: 'cra', label: 'CRA (GST/HST)' },
  rq:  { id: 'rq',  label: 'Revenu Québec (QST)' },
}

const round2 = n => Math.round(n * 100) / 100

// Tax is owed once an invoice is issued, so Sent and Paid invoices both count; drafts do not.
// `breakdown` is getTaxBreakdown from invoiceUtils.js (passed in to keep this file free of imports).
// `brand` ('seniors' | 'business') limits it to one brand; leave it out for both together.
export function collectedByAgency(invoices, breakdown, brand) {
  const out = { cra: 0, rq: 0 }
  for (const inv of invoices || []) {
    if (inv.status !== 'sent' && inv.status !== 'paid') continue
    if (brand && (inv.brand === 'business' ? 'business' : 'seniors') !== brand) continue
    const b = breakdown(inv)
    out.cra = round2(out.cra + b.gstToCRA + b.hstToCRA)
    out.rq  = round2(out.rq + b.qstToRevQC)
  }
  return out
}

// `brand` limits it to payments recorded for that brand; leave it out to count every payment.
export function remittedByAgency(remittances, brand) {
  const out = { cra: 0, rq: 0 }
  for (const r of remittances || []) {
    if (out[r.agency] === undefined) continue
    if (brand && r.brand !== brand) continue
    out[r.agency] = round2(out[r.agency] + (parseFloat(r.amount) || 0))
  }
  return out
}

// Collected minus remitted. Positive = still to pay; negative = overpaid (a credit or refund due).
export function owingByAgency(collected, remitted) {
  return { cra: round2(collected.cra - remitted.cra), rq: round2(collected.rq - remitted.rq) }
}

// Problem text for the "record a payment" form; '' when fine.
export function remittanceProblem(r) {
  if (!AGENCIES[r.agency]) return 'Choose who you paid.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.paid_on || '')) return 'Enter the date you paid.'
  const amt = parseFloat(r.amount)
  if (!(amt >= 0) || Number.isNaN(amt)) return 'Enter the amount paid.'
  return ''
}
