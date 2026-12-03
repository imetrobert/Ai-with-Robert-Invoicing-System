// Business expenses for a Quebec sole proprietor (federal T2125 + Quebec TP-80-V).
// Pure functions (no browser or database) so scripts/check_expenses.mjs can test them.
//   Rules built in: meals are 50% deductible; motor vehicle costs are prorated by business km / total km;
//   "business use %" covers home office, phone and similar; equipment over about $500 is "capital" (claimed
//   through capital cost allowance, the accountant decides) so it is NOT counted as an expense of the year;
//   GST/QST paid are either claimed back as credits (when registered) or count as part of the cost (when not).
//   Line numbers are the federal T2125 lines; Revenu Quebec's TP-80-V uses its own numbers, the accountant maps them.
export const CATEGORIES = [
  { id: 'advertising',  label: 'Advertising',                                   line: '8521' },
  { id: 'meals',        label: 'Meals and entertainment (50% deductible)',      line: '8523' },
  { id: 'insurance',    label: 'Insurance',                                     line: '8690' },
  { id: 'bank',         label: 'Interest and bank charges',                     line: '8710' },
  { id: 'licences',     label: 'Business taxes, licences, memberships',         line: '8760' },
  { id: 'office',       label: 'Office expenses (small items)',                 line: '8810' },
  { id: 'supplies',     label: 'Office stationery and supplies',                line: '8811' },
  { id: 'professional', label: 'Professional fees (accounting, legal)',         line: '8860' },
  { id: 'admin',        label: 'Management and administration fees',            line: '8871' },
  { id: 'rent',         label: 'Rent',                                          line: '8910' },
  { id: 'repairs',      label: 'Repairs and maintenance',                       line: '8960' },
  { id: 'travel',       label: 'Travel',                                        line: '9200' },
  { id: 'utilities',    label: 'Telephone and utilities',                       line: '9220' },
  { id: 'delivery',     label: 'Delivery, freight and express',                 line: '9275' },
  { id: 'vehicle',      label: 'Motor vehicle (fuel, insurance, repairs)',      line: '9281' },
  { id: 'home',         label: 'Business use of home',                          line: '9945' },
  { id: 'other',        label: 'Other (software, subscriptions)',               line: '9270' },
  { id: 'capital',      label: 'Equipment over about $500 (accountant decides)', line: '9936' },
]
export const CATEGORY_IDS = CATEGORIES.map(c => c.id)
export const categoryOf = id => CATEGORIES.find(c => c.id === id)

const GST_RATE = 0.05
const QST_RATE = 0.09975
const round2 = n => Math.round(n * 100) / 100
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }

// "I paid $X in total": split it into price, GST and QST.
//   qc     = Quebec purchase with GST 5% + QST 9.975% included (QST is worked out on the price before GST)
//   none   = no tax on the receipt (insurance, bank fees, many fees)
// The last amount is the remainder, so price + GST + QST always equals the total paid.
export function splitTotal(total, mode) {
  const t = round2(num(total))
  if (mode === 'none') return { before: t, gst: 0, qst: 0 }
  const before = round2(t / (1 + GST_RATE + QST_RATE))
  const gst = round2(before * GST_RATE)
  return { before, gst, qst: round2(t - before - gst) }
}

// Problem text for the expense form; '' when fine.
export function expenseProblem(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.spent_on || '')) return 'Enter the date of the purchase.'
  if (!String(f.vendor || '').trim()) return 'Enter who you paid.'
  if (!CATEGORY_IDS.includes(f.category)) return 'Choose a category.'
  const parts = [f.amount_before_tax, f.gst, f.qst].map(num)
  if (parts.some(p => p < 0)) return 'Amounts cannot be negative.'
  if (!(parts[0] + parts[1] + parts[2] > 0)) return 'Enter the amount paid.'
  const pct = num(f.business_use_pct)
  if (!(pct > 0 && pct <= 100)) return 'Business use must be between 1 and 100%.'
  return ''
}

// Business-use percentage of the vehicle for the year: business km / total km driven. null = not known yet.
export function vehiclePercent(businessKm, totalKm) {
  const t = num(totalKm)
  if (!(t > 0)) return null
  return Math.min(100, round2((num(businessKm) / t) * 100))
}

// What one expense row counts for. `vehiclePct` (0-100) applies to motor-vehicle rows only.
export function lineAmounts(r, vehiclePct) {
  const before = num(r.amount_before_tax), gst = num(r.gst), qst = num(r.qst)
  const recoverable = !!r.tax_recoverable
  const use = Math.min(100, Math.max(0, num(r.business_use_pct ?? 100))) / 100
  const meal = r.category === 'meals' ? 0.5 : 1
  const veh = r.category === 'vehicle' ? Math.min(100, Math.max(0, vehiclePct == null ? 100 : vehiclePct)) / 100 : 1
  const f = use * meal * veh
  const cost = round2((before + (recoverable ? 0 : gst + qst)) * f)
  return {
    cost,                                           // claimable cost (before the capital rule)
    capital: r.category === 'capital',
    itcGst: recoverable ? round2(gst * f) : 0,      // GST claimed back as an input tax credit
    itcQst: recoverable ? round2(qst * f) : 0,      // QST claimed back as an input tax refund
    paid: round2(before + gst + qst),
  }
}

// Totals for a list of expense rows (already limited to the year).
export function totalsByCategory(rows, vehiclePct) {
  const byCategory = {}
  let deductible = 0, capital = 0, itcGst = 0, itcQst = 0, noReceipt = 0, paid = 0
  for (const r of rows || []) {
    const a = lineAmounts(r, vehiclePct)
    const c = (byCategory[r.category] ||= { count: 0, paid: 0, deductible: 0 })
    c.count += 1; c.paid = round2(c.paid + a.paid)
    if (a.capital) capital = round2(capital + a.cost)
    else { c.deductible = round2(c.deductible + a.cost); deductible = round2(deductible + a.cost) }
    itcGst = round2(itcGst + a.itcGst); itcQst = round2(itcQst + a.itcQst); paid = round2(paid + a.paid)
    if (!r.receipt_path) noReceipt += 1
  }
  return { byCategory, deductible, capital, itcGst, itcQst, noReceipt, paid, count: (rows || []).length }
}

// Deductible cost split by brand: 'seniors', 'business' or 'shared' (no brand chosen).
export function deductibleByBrand(rows, vehiclePct) {
  const out = { seniors: 0, business: 0, shared: 0 }
  for (const r of rows || []) {
    const a = lineAmounts(r, vehiclePct)
    if (a.capital) continue
    const k = r.brand === 'seniors' || r.brand === 'business' ? r.brand : 'shared'
    out[k] = round2(out[k] + a.cost)
  }
  return out
}

export const inYear = (date, year) => !!date && String(date).slice(0, 4) === String(year)

// The whole year in one object.
//   revenue    = money billed before tax on PAID invoices dated in the year (pass those invoices; `breakdown` is getTaxBreakdown)
//   collected  = { cra, rq } tax charged on SENT and PAID invoices in the year (from remittances.js collectedByAgency)
//   expenses   = expense rows of the year; trips = mileage rows of the year; totalKm = km driven in the year (odometer)
export function yearSummary({ paidInvoices, collected, expenses, trips, totalKm, breakdown }) {
  const revenue = round2((paidInvoices || []).reduce((s, i) => s + breakdown(i).taxable, 0))
  const businessKm = round2((trips || []).reduce((s, t) => s + num(t.km), 0))
  const vehiclePct = vehiclePercent(businessKm, totalKm)
  const t = totalsByCategory(expenses, vehiclePct)
  const hasVehicleCosts = !!(t.byCategory.vehicle && t.byCategory.vehicle.count)
  return {
    revenue, businessKm, totalKm: num(totalKm), vehiclePct,
    expenses: t, netIncome: round2(revenue - t.deductible),
    gstNet: round2((collected?.cra || 0) - t.itcGst),   // positive = owed to the CRA
    qstNet: round2((collected?.rq || 0) - t.itcQst),    // positive = owed to Revenu Quebec
    collected: collected || { cra: 0, rq: 0 },
    needsVehicleKm: hasVehicleCosts && vehiclePct === null,
  }
}

function esc(v) {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
const row = cells => cells.map(esc).join(',')
const m = n => (Math.round(n * 100) / 100).toFixed(2)

// One CSV for the accountant: summary, expenses by category with the T2125 line, tax credits, then every expense and trip.
export function buildExpensesCsv(sum, expenses, trips, year) {
  const L = []
  L.push(row(['AI With Robert - business year summary', year]))
  L.push(row(['Revenue is billed before tax on paid invoices by service date. Line numbers are federal T2125; Revenu Quebec TP-80-V uses its own numbers.']))
  L.push('')
  L.push(row(['SUMMARY', 'Amount']))
  L.push(row(['Revenue before tax (paid invoices)', m(sum.revenue)]))
  L.push(row(['Deductible expenses', m(sum.expenses.deductible)]))
  L.push(row(['Net business income (before capital cost allowance)', m(sum.netIncome)]))
  L.push(row(['Equipment bought (capital, not in expenses above)', m(sum.expenses.capital)]))
  L.push('')
  L.push(row(['TAX', 'Collected on invoices', 'Claimed back on purchases', 'Net (positive = owed)']))
  L.push(row(['GST (CRA)', m(sum.collected.cra), m(sum.expenses.itcGst), m(sum.gstNet)]))
  L.push(row(['QST (Revenu Quebec)', m(sum.collected.rq), m(sum.expenses.itcQst), m(sum.qstNet)]))
  L.push('')
  L.push(row(['MOTOR VEHICLE', 'Business km', 'Total km', 'Business use %']))
  L.push(row(['', m(sum.businessKm), m(sum.totalKm), sum.vehiclePct === null ? 'not known' : m(sum.vehiclePct)]))
  L.push('')
  L.push(row(['EXPENSES BY CATEGORY', 'T2125 line', 'Items', 'Paid (with tax)', 'Deductible']))
  for (const c of [...CATEGORIES].sort((a, b) => a.line.localeCompare(b.line))) {
    const t = sum.expenses.byCategory[c.id]
    if (t) L.push(row([c.label, c.line, t.count, m(t.paid), c.id === 'capital' ? '0.00 (capital)' : m(t.deductible)]))
  }
  L.push('')
  L.push(row(['Date', 'Who', 'Category', 'Brand', 'Before tax', 'GST', 'QST', 'Tax claimed back', 'Business use %', 'Receipt', 'Note']))
  for (const e of [...(expenses || [])].sort((a, b) => String(a.spent_on).localeCompare(String(b.spent_on)))) {
    L.push(row([e.spent_on, e.vendor, categoryOf(e.category)?.label || e.category, e.brand || 'shared', m(num(e.amount_before_tax)), m(num(e.gst)), m(num(e.qst)),
      e.tax_recoverable ? 'yes' : 'no', num(e.business_use_pct ?? 100), e.receipt_path ? 'yes' : 'NO', e.description || e.notes || '']))
  }
  L.push('')
  L.push(row(['Trip date', 'From', 'To', 'Purpose', 'Km']))
  for (const t of [...(trips || [])].sort((a, b) => String(a.trip_on).localeCompare(String(b.trip_on)))) {
    L.push(row([t.trip_on, t.from_place || '', t.to_place || '', t.purpose, num(t.km)]))
  }
  return L.join('\r\n') + '\r\n'
}
