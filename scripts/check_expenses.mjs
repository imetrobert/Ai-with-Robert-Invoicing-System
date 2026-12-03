// Checks the expense maths (src/lib/expenses.js). Run: node scripts/check_expenses.mjs
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../src/lib/expenses.js', import.meta.url), 'utf8')
const L = new Function(src.replace(/^export /gm, '') +
  '\nreturn { CATEGORIES, splitTotal, expenseProblem, vehiclePercent, lineAmounts, totalsByCategory, deductibleByBrand, yearSummary, buildExpensesCsv, inYear }')()
let bad = 0
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.error('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)) } }

// split a Quebec total: 114.98 -> 100 + 5 + 9.98 (9.975 rounds to 9.98)
const s = L.splitTotal(114.98, 'qc'); eq('split sum', Math.round((s.before + s.gst + s.qst) * 100), 11498); eq('split before', s.before, 100)
eq('split none', L.splitTotal(50, 'none'), { before: 50, gst: 0, qst: 0 })

// tax paid: not registered = part of cost, registered = claimed back
const base = { category: 'office', amount_before_tax: 100, gst: 5, qst: 9.98, business_use_pct: 100 }
eq('unregistered cost', L.lineAmounts({ ...base, tax_recoverable: false }).cost, 114.98)
eq('registered cost', L.lineAmounts({ ...base, tax_recoverable: true }).cost, 100)
eq('registered itc', [L.lineAmounts({ ...base, tax_recoverable: true }).itcGst, L.lineAmounts({ ...base, tax_recoverable: true }).itcQst], [5, 9.98])
// meals 50%, business use 50%
eq('meals half', L.lineAmounts({ ...base, category: 'meals', tax_recoverable: true }).cost, 50)
eq('use 40%', L.lineAmounts({ ...base, tax_recoverable: true, business_use_pct: 40 }).cost, 40)
// vehicle: 100 spent, 6000 of 10000 km business = 60
eq('vehicle pct', L.vehiclePercent(6000, 10000), 60); eq('vehicle unknown', L.vehiclePercent(10, 0), null)
eq('vehicle cost', L.lineAmounts({ ...base, category: 'vehicle', tax_recoverable: true }, 60).cost, 60)
// capital is kept out of deductible
const t = L.totalsByCategory([{ ...base, tax_recoverable: true, spent_on: '2027-01-02' }, { ...base, category: 'capital', amount_before_tax: 900, gst: 0, qst: 0, tax_recoverable: true }])
eq('deductible excludes capital', [t.deductible, t.capital, t.noReceipt], [100, 900, 2])
eq('by brand', L.deductibleByBrand([{ ...base, brand: 'business', tax_recoverable: true }, { ...base, tax_recoverable: true }]), { seniors: 0, business: 100, shared: 100 })

// problems
eq('problem date', L.expenseProblem({ ...base, vendor: 'x', spent_on: '' }) !== '', true)
eq('problem ok', L.expenseProblem({ ...base, vendor: 'x', spent_on: '2027-01-02' }), '')
eq('problem pct', L.expenseProblem({ ...base, vendor: 'x', spent_on: '2027-01-02', business_use_pct: 0 }) !== '', true)

// year summary: 1000 revenue, 100 expense with credits, tax collected 50 / 99.75
const inv = [{ subtotal: 1000, discount_amount: 0 }]
const sum = L.yearSummary({ paidInvoices: inv, collected: { cra: 50, rq: 99.75 }, expenses: [{ ...base, tax_recoverable: true }], trips: [{ km: 60 }], totalKm: 100, breakdown: i => ({ taxable: i.subtotal - i.discount_amount }) })
eq('summary net', sum.netIncome, 900); eq('summary gst', sum.gstNet, 45); eq('summary qst', sum.qstNet, 89.77)
eq('vehicle needs km', L.yearSummary({ paidInvoices: [], collected: null, expenses: [{ ...base, category: 'vehicle' }], trips: [], totalKm: 0, breakdown: () => ({ taxable: 0 }) }).needsVehicleKm, true)
const csv = L.buildExpensesCsv(sum, [{ ...base, spent_on: '2027-01-02', vendor: 'A, "B"' }], [{ trip_on: '2027-01-03', purpose: 'client', km: 60 }], 2027)
eq('csv quoting', csv.includes('"A, ""B"""'), true); eq('csv no receipt flag', csv.includes(',NO,'), true)
if (bad) { console.error(bad + ' expense check(s) failed'); process.exit(1) }
console.log('Expense checks OK')
