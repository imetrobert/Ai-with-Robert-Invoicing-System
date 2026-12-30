// Checks the reminder cadence rules. Run: node scripts/check_reminders.mjs
import { DEFAULT_CADENCE, parseCadence, cadenceText, stageFor, remindedStage, dueReminders } from '../src/lib/reminderRules.js'

const bad = []
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

eq('default cadence', DEFAULT_CADENCE, [3, 10, 20])
eq('parse a typed list', parseCadence('20, 3 ,10'), [3, 10, 20])
eq('parse an array', parseCadence([10, 3, 3, 0, -2]), [3, 10])
eq('empty falls back', parseCadence(''), [3, 10, 20])
eq('nonsense falls back', parseCadence('abc'), [3, 10, 20])
eq('text', cadenceText([3, 10, 20]), '3, 10, 20')

eq('not late', stageFor(0, DEFAULT_CADENCE), 0)
eq('before the first day', stageFor(2, DEFAULT_CADENCE), 0)
eq('first stage', stageFor(3, DEFAULT_CADENCE), 1)
eq('still first stage', stageFor(9, DEFAULT_CADENCE), 1)
eq('second stage', stageFor(10, DEFAULT_CADENCE), 2)
eq('third stage', stageFor(25, DEFAULT_CADENCE), 3)

const due = '2026-12-01'
const inv = (over = {}) => ({ id: '1', status: 'sent', due_date: due, total: 100, payments: [], ...over })
eq('no reminder yet', remindedStage(inv(), DEFAULT_CADENCE), 0)
eq('count wins when present', remindedStage(inv({ reminder_count: 2, reminded_at: '2026-12-04T12:00:00Z' }), DEFAULT_CADENCE), 2)
eq('last reminder read against the due date', remindedStage(inv({ reminded_at: '2026-12-11T15:00:00Z' }), DEFAULT_CADENCE), 2)
eq('reminder sent on the due date', remindedStage(inv({ reminded_at: '2026-12-01T15:00:00Z' }), DEFAULT_CADENCE), 0)

// dueReminders needs the app's own daysOverdue; here it is computed the same way (whole days past due).
const daysOverdue = today => i => Math.floor((new Date(today + 'T12:00:00') - new Date(i.due_date + 'T12:00:00')) / 86400000)

const list = [
  inv({ id: 'a' }),                                            // 12 days late, nothing sent -> stage 2 due
  inv({ id: 'b', reminder_count: 2 }),                         // 12 days late, 2 sent -> nothing due
  inv({ id: 'c', status: 'draft' }),                           // draft -> never
  inv({ id: 'd', status: 'paid' }),                            // paid -> never
  inv({ id: 'e', due_date: null }),                            // no due date -> never
  inv({ id: 'f', payments: [{ amount: 100 }] }),               // nothing owed -> never
  inv({ id: 'g', payments: [{ amount: 40 }] }),                // part paid, still owed -> due
  inv({ id: 'h', due_date: '2026-12-20' }),                    // not late yet -> never
]
const got = dueReminders(list, DEFAULT_CADENCE, daysOverdue('2026-12-13')).map(r => [r.inv.id, r.stage, r.daysLate])
eq('due list', got, [['a', 2, 12], ['g', 2, 12]])

const oneStage = dueReminders([inv({ id: 'x' })], [30], daysOverdue('2026-12-13'))
eq('custom cadence not reached', oneStage, [])

if (bad.length) { bad.forEach(b => console.log('FAIL ' + b)); process.exit(1) }
console.log('OK: reminder cadence rules behave (defaults, parsing, stages, due list, paid and part-paid invoices)')
