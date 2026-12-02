// Checks partial payments, the monthly repeat date and the reminder rule. Run: node scripts/check_payments.mjs
import { amountPaid, balanceDue, isPartlyPaid, withPayment, withoutPayment } from '../src/lib/payments.js'
import { nextMonthly, dueForRepeat } from '../src/lib/recurring.js'
import { needsAutoReminder } from '../src/lib/reminderRule.js'
const bad = []
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

const inv = { total: 900, status: 'sent', payments: [] }
eq('nothing paid', [amountPaid(inv), balanceDue(inv), isPartlyPaid(inv)], [0, 900, false])
const a = withPayment(inv, { date: '2026-12-02', amount: 300, method: 'Interac' })
eq('part paid stays sent', a.status, 'sent')
eq('balance after part', balanceDue({ ...inv, ...a }), 600)
eq('partly paid', isPartlyPaid({ ...inv, ...a }), true)
const b = withPayment({ ...inv, ...a }, { date: '2026-12-09', amount: 600 })
eq('fully paid', b.status, 'paid')
eq('no balance', balanceDue({ ...inv, ...b }), 0)
eq('remove a payment reopens', withoutPayment({ ...inv, ...b }, 1).status, 'sent')
eq('old paid invoice counts as paid', amountPaid({ total: 120, status: 'paid' }), 120)
eq('draft with payment becomes sent', withPayment({ total: 100, status: 'draft' }, { date: '2026-12-02', amount: 40 }).status, 'sent')
eq('marked Paid by hand owes nothing', balanceDue({ total: 900, status: 'paid', payments: [{ amount: 300 }] }), 0)
eq('cents', balanceDue({ total: 100.1, payments: [{ amount: 33.37 }, { amount: 66.73 }] }), 0)

eq('next month', nextMonthly('2026-12-15'), '2027-01-15')
eq('end of month kept', nextMonthly('2027-01-31'), '2027-02-28')
eq('leap year', nextMonthly('2028-01-31'), '2028-02-29')
eq('due for repeat', dueForRepeat({ repeat_monthly: true, repeat_next: '2026-12-01' }, '2026-12-02'), true)
eq('not yet', dueForRepeat({ repeat_monthly: true, repeat_next: '2026-12-10' }, '2026-12-02'), false)
eq('repeat off', dueForRepeat({ repeat_monthly: false, repeat_next: '2026-12-01' }, '2026-12-02'), false)

const due = { status: 'sent', client_email: 'a@b.c', due_date: '2026-11-25', total: 100, payments: [] }
eq('reminder due', needsAutoReminder(due, '2026-11-28', 3), true)
eq('not yet overdue enough', needsAutoReminder(due, '2026-11-27', 3), false)
eq('only once', needsAutoReminder({ ...due, auto_reminded_at: '2026-11-28T15:00:00Z' }, '2026-12-05', 3), false)
eq('paid gets none', needsAutoReminder({ ...due, status: 'paid' }, '2026-12-05', 3), false)
eq('no email gets none', needsAutoReminder({ ...due, client_email: null }, '2026-12-05', 3), false)
eq('manual reminder after due counts', needsAutoReminder({ ...due, reminded_at: '2026-11-27T15:00:00Z' }, '2026-11-28', 3), false)
eq('balance paid gets none', needsAutoReminder({ ...due, payments: [{ amount: 100 }] }, '2026-12-05', 3), false)

if (bad.length) { console.log('PROBLEMS:\n - ' + bad.join('\n - ')); process.exit(1) }
console.log('OK: partial payments, monthly repeat and reminder rule behave as expected')
