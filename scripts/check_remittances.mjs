// Checks the tax collected / remitted tally and the tax-number rules. Run: node scripts/check_remittances.mjs
import { readFileSync } from 'node:fs'
const load = f => readFileSync(new URL('../src/lib/' + f, import.meta.url), 'utf8')
const utilsSrc = load('invoiceUtils.js')
  .replace(/^import .*$/m, 'const brandOf = b => ({ numberPrefix: b === "business" ? "AWR-B-" : "AWR-" }); const DEFAULT_BRAND = "seniors";')
  .replace(/^export /gm, '')
const { getTaxBreakdown } = new Function(utilsSrc + '\nreturn { getTaxBreakdown }')()
const rem = new Function(load('remittances.js').replace(/^export /gm, '') + '\nreturn { collectedByAgency, remittedByAgency, owingByAgency, remittanceProblem }')()
const tn = new Function(load('taxNumbers.js').replace(/^export /gm, '') + '\nreturn { invoiceTaxNumbers, taxNumberText }')()
const bad = []
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

// A Quebec invoice: $1000 taxable -> GST 50, QST 99.75. An Ontario one: $200 -> HST 26.
const qc  = (extra = {}) => ({ brand: 'seniors',  province: 'QC', gst_enabled: true, subtotal: 1000, discount_amount: 0, gst_amount: 149.75, status: 'paid', ...extra })
const on  = (extra = {}) => ({ brand: 'business', province: 'ON', gst_enabled: true, subtotal: 200,  discount_amount: 0, gst_amount: 26,     status: 'sent', ...extra })
const none = { brand: 'seniors', province: 'QC', gst_enabled: false, subtotal: 500, discount_amount: 0, gst_amount: 0, status: 'paid' }
const invs = [qc(), on(), none, qc({ status: 'draft' })]

eq('collected, both brands (drafts and no-tax ignored)', rem.collectedByAgency(invs, getTaxBreakdown), { cra: 76, rq: 99.75 })
eq('collected, seniors only', rem.collectedByAgency(invs, getTaxBreakdown, 'seniors'), { cra: 50, rq: 99.75 })
eq('collected, business only', rem.collectedByAgency(invs, getTaxBreakdown, 'business'), { cra: 26, rq: 0 })
const paid = [{ agency: 'cra', amount: '50', brand: null }, { agency: 'rq', amount: 99.75, brand: null }, { agency: 'cra', amount: 10, brand: 'business' }]
eq('remitted, everything', rem.remittedByAgency(paid), { cra: 60, rq: 99.75 })
eq('remitted, business only', rem.remittedByAgency(paid, 'business'), { cra: 10, rq: 0 })
eq('owing', rem.owingByAgency({ cra: 76, rq: 99.75 }, { cra: 60, rq: 99.75 }), { cra: 16, rq: 0 })
eq('overpaid is negative', rem.owingByAgency({ cra: 10, rq: 0 }, { cra: 12.5, rq: 0 }), { cra: -2.5, rq: 0 })
eq('cents add up', rem.remittedByAgency([{ agency: 'cra', amount: 0.1 }, { agency: 'cra', amount: 0.2 }]), { cra: 0.3, rq: 0 })
eq('good payment', rem.remittanceProblem({ agency: 'cra', paid_on: '2027-01-31', amount: '120.5' }), '')
eq('bad agency', rem.remittanceProblem({ agency: 'x', paid_on: '2027-01-31', amount: '1' }) !== '', true)
eq('bad date', rem.remittanceProblem({ agency: 'rq', paid_on: '', amount: '1' }) !== '', true)
eq('bad amount', rem.remittanceProblem({ agency: 'rq', paid_on: '2027-01-31', amount: 'abc' }) !== '', true)

// Numbers printed on an invoice: only when it charged tax and the show switch is not off.
const nums = { gst_number: '123456789 RT0001', qst_number: '1234567890 TQ0001' }
eq('printed when tax charged', tn.invoiceTaxNumbers({ gst_enabled: true, ...nums }), { gst: '123456789 RT0001', qst: '1234567890 TQ0001' })
eq('hidden when show is off', tn.invoiceTaxNumbers({ gst_enabled: true, show_tax_numbers: false, ...nums }), { gst: '', qst: '' })
eq('hidden when no tax charged', tn.invoiceTaxNumbers({ gst_enabled: false, ...nums }), { gst: '', qst: '' })
eq('nothing for an old invoice', tn.invoiceTaxNumbers({ gst_enabled: true }), { gst: '', qst: '' })
eq('text for an old invoice is empty', tn.taxNumberText('en', tn.invoiceTaxNumbers({ gst_enabled: true })), '')

if (bad.length) { console.log('PROBLEMS:\n - ' + bad.join('\n - ')); process.exit(1) }
console.log('Tax tally and tax number checks passed.')
