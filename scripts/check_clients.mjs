// Checks per-client pricing without installing anything: rate lookup, package end date and allowance,
// the phone tally prompts and the savings arithmetic. Example numbers only.
// Run:  node scripts/check_clients.mjs      (prints OK or the exact failing case; exit code 1 on failure)
import { readFileSync } from 'node:fs'
import { SERVICES, BUSINESS_SERVICES } from '../src/lib/services.js'
import * as phone from '../src/lib/phoneSupport.js'
import * as savings from '../src/lib/savings.js'

const src = readFileSync(new URL('../src/lib/clients.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export /gm, '')
const deps = { SERVICES, BUSINESS_SERVICES, ...phone, lineAmount: savings.lineAmount, savingsOf: savings.savingsOf, todayET: () => '2030-03-10', supabase: null }
const c = new Function(...Object.keys(deps), src + '\nreturn { findClient, clientRateFor, phoneRatesFor, priceLine, pricePhoneLine, withStandard, clientSavingsToDate, tallyPrompt, callLine, allowanceUsed, customKey, isCustomKey, customName, lineKey }')(...Object.values(deps))
const bad = []
const chk = (name, ok) => { if (!ok) bad.push(name) }
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

const rate = (service_key, standard_rate, client_rate, more = {}) => ({ service_key, standard_rate, client_rate, allowance_quantity: null, package_started_on: null, ends_on: null, active: true, ...more })
const client = (rates = [], more = {}) => ({ id: 'c1', email: 'main@example.com', alt_emails: ['other@example.com'], rates, calls: [], ...more })
const hour = 'online-session', std = c.clientRateFor(client(), hour)
const today = '2030-03-10'
const at = rates => c.clientRateFor(client(rates), hour, [], today)

eq('main email', c.findClient([client()], ' Main@Example.com')?.id, 'c1')
eq('alternate email', c.findClient([client()], 'other@example.com')?.id, 'c1')
eq('unknown email', c.findClient([client()], 'nobody@example.com'), null)
eq('override', at([rate(hour, std, 40)]), 40)
eq('off row', at([rate(hour, std, 40, { active: false })]), std)
eq('ends today', at([rate(hour, std, 40, { ends_on: today })]), 40)
eq('ended', at([rate(hour, std, 40, { ends_on: '2030-03-09' })]), std)
const pack = rate(hour, std, 40, { allowance_quantity: 3, package_started_on: '2030-01-01' })
const inv = (quantity, service_date, more = {}) => ({ client_id: 'c1', service_date, services: [{ service_id: hour, quantity, rate: 40 }], ...more })
eq('allowance left', c.clientRateFor(client([pack]), hour, [inv(2, '2030-02-01')], today), 40)
eq('allowance used up', c.clientRateFor(client([pack]), hour, [inv(3, '2030-02-01')], today), std)
eq('before the package', c.clientRateFor(client([pack]), hour, [inv(3, '2029-12-31')], today), 40)
eq('by alternate email', c.allowanceUsed(client(), pack, [inv(1, '2030-02-01', { client_id: null, client_email: 'other@example.com' })]), 1)
eq('another client id wins over email', c.allowanceUsed(client(), pack, [inv(1, '2030-02-01', { client_id: 'c2', client_email: 'main@example.com' })]), 0)

eq('phone defaults unchanged', [phone.phoneAmount(30), phone.phoneAmount(30, {})], [45, 45])
const phoneRows = [rate('phone-first-block', 20, 10), rate('phone-next-block', 25, 15)]
eq('phone rates', c.phoneRatesFor(client(phoneRows), [], today), { first: 10, next: 15 })
eq('phone amount at client rates', phone.phoneAmount(45, c.phoneRatesFor(client(phoneRows), [], today)), 40)

// tally: threshold, and month end only when switched on
const call = (minutes, call_date, more = {}) => ({ id: call_date, minutes, call_date, amount: 20, first_rate: 20, next_rate: 25, invoice_id: null, ...more })
const who = (more, calls) => client([], { phone_tally_threshold_minutes: 60, month_end_invoicing: false, calls, ...more })
eq('at the threshold', c.tallyPrompt(who({}, [call(60, '2030-03-01')]), today)?.reason, 'threshold')
eq('below, mid month', c.tallyPrompt(who({ month_end_invoicing: true }, [call(15, '2030-03-01')]), today), null)
eq('below, last day, month end off', c.tallyPrompt(who({}, [call(15, '2030-03-01')]), '2030-03-31'), null)
eq('below, older month, month end off', c.tallyPrompt(who({}, [call(15, '2030-01-05')]), today), null)
eq('below, last day, month end on', c.tallyPrompt(who({ month_end_invoicing: true }, [call(15, '2030-03-01')]), '2030-03-31')?.reason, 'month-end')
eq('below, older month, month end on', c.tallyPrompt(who({ month_end_invoicing: true }, [call(15, '2030-02-27')]), today)?.reason, 'month-end')
eq('billed calls do not count', c.tallyPrompt(who({}, [call(90, '2030-03-01', { invoice_id: 'x' })]), today), null)

// savings: the charged amount stays the client rate and the saving is only reported
const line = c.priceLine({ service_id: hour, quantity: 2, rate: std }, client([rate(hour, std, 40)]), [], 'en', today)
eq('line priced', [line.rate, line.standard_amount], [40, std * 2])
eq('quantity change', c.withStandard({ ...line, quantity: 3 }).standard_amount, std * 3)
eq('saving', savings.savingsOf(line), { regular: std * 2, charged: 80, saved: std * 2 - 80 })
eq('typed rate is kept', c.priceLine({ service_id: hour, quantity: 1, rate: 33 }, client([rate(hour, std, 40)]), [], 'en', today).rate, 33)
eq('client removed', c.priceLine(line, null, [], 'en', today).rate, std)
const ph = c.pricePhoneLine({ service_id: 'phone-support' }, 30, client(phoneRows), [], 'en', today)
eq('phone line', [ph.rate, ph.standard_amount], [25, 45])
const logged = c.callLine({ id: 'k', call_date: today, minutes: 30, amount: 25, first_rate: 10, next_rate: 15 }, client(phoneRows), 'en')
eq('logged call keeps its price', [c.priceLine(logged, null, [], 'en', today).rate, logged.standard_amount], [25, 45])
eq('saved to date', c.clientSavingsToDate(client(), [{ client_id: 'c1', services: [line, ph, { rate: 5, quantity: 1 }] }, { client_id: 'c2', services: [line] }]), std * 2 - 80 + 20)

// Custom Service lines: a client rate is stored by the name typed on the line, so a tutoring line can
// carry its own rate while the catalog services keep theirs.
const tut = c.customKey('AI Tutoring Session')
const custom = (rate, name = 'AI Tutoring Session') => ({ service_id: 'custom', service_name: name, description: '', quantity: 2.5, people: 1, rate })
const tutRow = rate(tut, 175, 150)
eq('custom key', tut, 'custom:ai tutoring session')
eq('custom row reads as its name', c.customName(tut), 'ai tutoring session')
eq('custom line, no price yet', c.priceLine(custom(0), client([tutRow]), [], 'en', today).rate, 150)
eq('custom line at the standard price', c.priceLine(custom(175), client([tutRow]), [], 'en', today).rate, 150)
eq('custom line, name case and spaces', c.priceLine(custom(175, '  ai tutoring SESSION '), client([tutRow]), [], 'en', today).rate, 150)
eq('custom line typed by hand is kept', c.priceLine(custom(200), client([tutRow]), [], 'en', today).rate, 200)
eq('custom line, another name', c.priceLine(custom(175, 'Website setup'), client([tutRow]), [], 'en', today).rate, 175)
eq('custom line, rate off', c.priceLine(custom(175), client([rate(tut, 175, 150, { active: false })]), [], 'en', today).rate, 175)
eq('custom line keeps its savings note', c.priceLine(custom(175), client([tutRow]), [], 'en', today).standard_amount, 437.5)
eq('custom line, no client', c.priceLine(custom(175), null, [], 'en', today).rate, 175)

// A third phone tier: first block, second block, then every block after that.
const ladder = { first: 15, second: 15, next: 20 }
eq('three tiers 15 min', phone.phoneAmount(15, ladder), 15)
eq('three tiers 30 min', phone.phoneAmount(30, ladder), 30)
eq('three tiers 45 min', phone.phoneAmount(45, ladder), 50)
eq('three tiers 60 min', phone.phoneAmount(60, ladder), 70)
eq('three tiers 4 h cap', phone.phoneAmount(240, ladder), 310)
eq('three tiers over the cap', phone.phoneAmount(300, ladder), 310)
chk('second block named', phone.phoneDescription(30, 'en', ladder).includes('second 15 at $15'))
chk('third block named', phone.phoneDescription(45, 'en', ladder).includes('$20 per 15 minutes started'))
eq('two tiers unchanged at an hour', phone.phoneAmount(60, { first: 15, next: 15 }), 60)
eq('catalog default unchanged', phone.phoneAmount(240), 395)
const secondRow = rate('phone-second-block', 25, 15)
eq('second block rate read', c.phoneRatesFor(client([rate('phone-first-block', 20, 15), secondRow, rate('phone-next-block', 25, 20)]), [], today), { first: 15, second: 15, next: 20 })
const logged3 = c.callLine({ id: 'k3', call_date: today, minutes: 60, amount: 70, first_rate: 15, second_rate: 15, next_rate: 20 }, client([rate('phone-first-block', 20, 15), secondRow, rate('phone-next-block', 25, 20)]), 'en')
eq('logged three-tier call amount', logged3.rate, 70)
chk('logged three-tier call describes the second block', logged3.description.includes('second 15 at $15'))
eq('logged three-tier call shows the standard', logged3.standard_amount, 95)

if (bad.length) { console.log('PROBLEMS:\n - ' + bad.join('\n - ')); process.exit(1) }
console.log('OK: client rates, phone tally and savings behave as expected')
