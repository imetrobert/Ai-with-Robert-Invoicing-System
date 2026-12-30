// Per-client pricing (tables clients, client_rates, phone_calls; access: invoicing app only).
// Client names, emails and prices live only in the database. Tested by scripts/check_clients.mjs.
import { supabase } from './supabase'
import { SERVICES, BUSINESS_SERVICES } from './services.js'
import { phoneAmount, phoneDescription, PHONE_FIRST, PHONE_SECOND, PHONE_NEXT } from './phoneSupport.js'
import { lineAmount, savingsOf } from './savings.js'
import { todayET } from './invoiceUtils'

export const PHONE_FIRST_KEY = 'phone-first-block'
export const PHONE_SECOND_KEY = 'phone-second-block'
export const PHONE_NEXT_KEY = 'phone-next-block'

// A client rate for a Custom Service line is keyed by the name typed on the line, so one client can hold
// a rate for each named custom service ("AI Tutoring Session") while a catalog service keeps its own id.
export const customKey = name => 'custom:' + String(name || '').trim().toLowerCase()
export const isCustomKey = key => String(key || '').startsWith('custom:')
export const customName = key => String(key || '').replace(/^custom:/, '')
export const lineKey = line => (line?.service_id === 'custom' ? customKey(line.service_name) : line?.service_id)

// "The database step has not been done yet" (missing table or column), as opposed to a passing error.
const notInstalled = e => !!e && (['42P01', '42703', '42883', 'PGRST202', 'PGRST204', 'PGRST205'].includes(e.code) || /does not exist|could not find/i.test(e.message || ''))

// Every client with its rate rows and calls, plus the invoice history used for allowances and savings.
export async function fetchClients() {
  const [c, r, p, i] = await Promise.all([
    supabase.from('clients').select('*').order('name', { ascending: true }),
    supabase.from('client_rates').select('*').order('created_at', { ascending: true }),
    supabase.from('phone_calls').select('*').order('call_date', { ascending: true }),
    supabase.from('invoices').select('id, client_id, client_email, status, service_date, services, brand').order('created_at', { ascending: false }),
  ])
  const missing = [c.error, r.error, p.error].find(notInstalled)
  const error = c.error || r.error || p.error || i.error
  if (error) return { available: false, error: missing ? '' : error.message, clients: [], invoices: [] }
  const clients = (c.data || []).map(client => ({
    ...client,
    rates: (r.data || []).filter(x => x.client_id === client.id),
    calls: (p.data || []).filter(x => x.client_id === client.id),
  }))
  return { available: true, error: '', clients, invoices: i.data || [] }
}

const lower = s => String(s || '').trim().toLowerCase()
export const emailsOf = client => [client.email, ...(client.alt_emails || [])].map(lower).filter(Boolean)

// The client an invoice email belongs to: the main address wins over an alternate one.
export function findClient(clients, email) {
  const em = lower(email)
  if (!em) return null
  return (clients || []).find(c => lower(c.email) === em) || (clients || []).find(c => emailsOf(c).includes(em)) || null
}

export function invoicesOf(client, invoices) {
  const emails = emailsOf(client)
  return (invoices || []).filter(inv => inv.client_id ? inv.client_id === client.id : emails.includes(lower(inv.client_email)))
}

// How much of a package has been used, counted from the client's own invoices since it started.
// Never a stored counter. For the two phone rows, one billed call counts as one.
export function allowanceUsed(client, row, invoices) {
  const phone = row.service_key === PHONE_FIRST_KEY || row.service_key === PHONE_NEXT_KEY
  let used = 0
  for (const inv of invoicesOf(client, invoices)) {
    if (row.package_started_on && String(inv.service_date || '') < row.package_started_on) continue
    for (const line of inv.services || []) {
      if (phone) { if (line.service_id === 'phone-support') used += 1 }
      else if (line.service_id === row.service_key) {
        const people = line.service_id === 'group-workshop' ? (parseFloat(line.people) || 1) : 1
        used += people * (parseFloat(line.quantity) || 1)
      }
    }
  }
  return used
}

export const hasAllowance = row => row.allowance_quantity !== null && row.allowance_quantity !== undefined && row.allowance_quantity !== ''
export const allowanceLeft = (client, row, invoices) => Math.max(0, Number(row.allowance_quantity) - allowanceUsed(client, row, invoices))
export const isExpired = (row, today = todayET()) => !!row.ends_on && row.ends_on < today

// The client's rate row for a service, only while it applies.
export function rateRow(client, serviceKey, invoices = [], today = todayET()) {
  const row = (client?.rates || []).find(r => r.service_key === serviceKey)
  if (!row || !row.active || isExpired(row, today)) return null
  if (hasAllowance(row) && allowanceLeft(client, row, invoices) <= 0) return null
  return row
}

export function catalogRate(serviceKey) {
  if (serviceKey === PHONE_FIRST_KEY) return PHONE_FIRST
  if (serviceKey === PHONE_SECOND_KEY) return PHONE_SECOND
  if (serviceKey === PHONE_NEXT_KEY) return PHONE_NEXT
  if (serviceKey === 'custom') return undefined
  return [...SERVICES, ...BUSINESS_SERVICES].find(s => s.id === serviceKey)?.rate
}

export function clientRateFor(client, serviceKey, invoices = [], today = todayET()) {
  const row = rateRow(client, serviceKey, invoices, today)
  return row ? Number(row.client_rate) : catalogRate(serviceKey)
}

// { first, next } for phoneAmount(); a missing value means the regular price.
export function phoneRatesFor(client, invoices = [], today = todayET()) {
  const rates = {}
  const first = rateRow(client, PHONE_FIRST_KEY, invoices, today)
  const second = rateRow(client, PHONE_SECOND_KEY, invoices, today)
  const next = rateRow(client, PHONE_NEXT_KEY, invoices, today)
  if (first) rates.first = Number(first.client_rate)
  if (second) rates.second = Number(second.client_rate)
  if (next) rates.next = Number(next.client_rate)
  return rates
}

// The regular phone price to compare with for this client.
export function standardPhoneRates(client) {
  const std = key => (client?.rates || []).find(r => r.service_key === key)?.standard_rate
  return {
    first: Number(std(PHONE_FIRST_KEY) ?? PHONE_FIRST),
    second: Number(std(PHONE_SECOND_KEY) ?? PHONE_SECOND),
    next: Number(std(PHONE_NEXT_KEY) ?? PHONE_NEXT),
  }
}

export function stripPricing(line) {
  const { standard_amount, standard_rate, auto_rate, phone_rates, ...rest } = line
  return rest
}

const units = line => (line.service_id === 'group-workshop' ? (parseFloat(line.people) || 1) : 1) * (parseFloat(line.quantity) || 1)
// After quantity or people change, the regular price of the line follows.
export const withStandard = line => (line.standard_rate === undefined || line.standard_rate === null) ? line
  : { ...line, standard_amount: Math.round(units(line) * Number(line.standard_rate) * 100) / 100 }

// A phone line for a number of minutes, at the client's rates when there are any.
export function pricePhoneLine(line, minutes, client, invoices, lang, today = todayET()) {
  const rates = client ? phoneRatesFor(client, invoices, today) : {}
  const amount = phoneAmount(minutes, rates)
  const out = { ...stripPricing(line), quantity: 1, rate: amount, description: phoneDescription(minutes, lang, rates) }
  if (rates.first === undefined && rates.second === undefined && rates.next === undefined) return out
  return { ...out, auto_rate: amount, phone_rates: rates, standard_amount: phoneAmount(minutes, standardPhoneRates(client)) }
}

// Price an existing line again (the client on the invoice changed, or lines were copied or pre-filled).
// A rate typed by hand is left alone, and so is a call taken from the call log.
export function priceLine(line, client, invoices, lang, today = todayET()) {
  if (line.phone_call_id) return line
  const rate = Number(line.rate)
  if (line.service_id === 'phone-support') {
    const minutes = parseInt(line.description, 10)
    if (!(minutes > 0)) return line
    if (![line.auto_rate, phoneAmount(minutes, line.phone_rates || {})].some(v => v !== undefined && Number(v) === rate)) return line
    const priced = pricePhoneLine(line, minutes, client, invoices, lang, today)
    const generated = ['en', 'fr'].some(l => phoneDescription(minutes, l, line.phone_rates || {}) === line.description)
    return generated ? priced : { ...priced, description: line.description }
  }
  const custom = line.service_id === 'custom'
  const key = lineKey(line)
  const regular = catalogRate(line.service_id)
  if (regular === undefined && !custom) return line
  const rows = (client?.rates || []).filter(r => r.service_key === key)
  const known = [line.auto_rate ?? regular, ...rows.map(r => r.client_rate)]
  if (!custom && !known.some(v => Number(v) === rate)) return line
  const row = client ? rateRow(client, key, invoices, today) : null
  if (row) {
    // A custom line keeps a price typed by hand. A line with no price yet, or one still at the client's
    // standard price or already at their rate, takes the client rate.
    if (custom && rate && ![row.standard_rate, row.client_rate, line.auto_rate].some(v => v !== undefined && v !== null && Number(v) === rate)) return line
    const price = Number(row.client_rate), std = Number(row.standard_rate)
    return withStandard({ ...stripPricing(line), rate: price, auto_rate: price, ...(Number.isFinite(std) ? { standard_rate: std } : {}) })
  }
  if (custom) return line
  if (line.standard_amount === undefined && rate === regular) return line
  return { ...stripPricing(line), rate: regular }
}

// What the client has saved on all their invoices. Shown in the app only.
export function clientSavingsToDate(client, invoices) {
  const total = invoicesOf(client, invoices).reduce((sum, inv) =>
    sum + (inv.services || []).reduce((s, line) => s + (savingsOf(line)?.saved || 0), 0), 0)
  return Math.round(total * 100) / 100
}

export function unbilledTally(client) {
  const calls = (client.calls || []).filter(c => !c.invoice_id)
  return {
    calls,
    minutes: calls.reduce((s, c) => s + Number(c.minutes), 0),
    amount: Math.round(calls.reduce((s, c) => s + Number(c.amount), 0) * 100) / 100,
  }
}

const isLastDayOfMonth = day => {
  const [y, m, d] = day.split('-').map(Number)
  return d === new Date(Date.UTC(y, m, 0)).getUTCDate()
}

// Whether to offer a draft invoice for this client's calls, and why. Nothing is ever sent automatically.
export function tallyPrompt(client, today = todayET()) {
  const tally = unbilledTally(client)
  if (!tally.minutes) return null
  const threshold = Number(client.phone_tally_threshold_minutes) || 0
  if (threshold > 0 && tally.minutes >= threshold) return { ...tally, reason: 'threshold' }
  if (client.month_end_invoicing) {
    const earliest = tally.calls.map(c => c.call_date).sort()[0]
    if (isLastDayOfMonth(today) || earliest.slice(0, 7) < today.slice(0, 7)) return { ...tally, reason: 'month-end' }
  }
  return null
}

// One invoice line for one logged call, at the price frozen when it was logged.
export function callLine(call, client, lang) {
  const rates = {
    first: Number(call.first_rate),
    next: Number(call.next_rate),
    ...(call.second_rate === undefined || call.second_rate === null ? {} : { second: Number(call.second_rate) }),
  }
  const std = standardPhoneRates(client)
  const line = {
    service_id: 'phone-support', phone_call_id: call.id, call_date: call.call_date,
    service_name: callName(call.call_date, lang),
    description: phoneDescription(call.minutes, lang, rates),
    quantity: 1, people: 1, rate: Number(call.amount), phone_rates: rates,
  }
  if (rates.first !== std.first || rates.next !== std.next || (rates.second !== undefined && rates.second !== std.second)) line.standard_amount = phoneAmount(call.minutes, std)
  return line
}

export const callName = (date, lang) => `${lang === 'fr' ? 'Soutien téléphonique' : 'Phone support'} · ${date}`
