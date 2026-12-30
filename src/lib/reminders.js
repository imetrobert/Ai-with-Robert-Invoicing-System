// Reading and saving the reminder cadence, and recording a reminder on an invoice.
// The database columns are optional: every call here still works before the SQL step is run.
import { supabase } from './supabase'
import { DEFAULT_CADENCE, parseCadence } from './reminderRules.js'

export async function fetchReminderCadence() {
  const { data, error } = await supabase.from('invoice_settings').select('reminder_cadence').eq('id', 1).maybeSingle()
  if (error) return DEFAULT_CADENCE   // column not added yet: use the defaults
  return parseCadence(data?.reminder_cadence)
}

export async function saveReminderCadence(days) {
  const { error } = await supabase.from('invoice_settings').update({ reminder_cadence: parseCadence(days) }).eq('id', 1)
  return { error: error ? error.message : '' }
}

// Sets reminded_at and appends to email_log; adds reminder_count when that column exists.
export async function recordReminder(id, now, emailLog, count) {
  const base = { reminded_at: now, email_log: emailLog }
  const payload = Number.isFinite(count) ? { ...base, reminder_count: count } : base
  const first = await supabase.from('invoices').update(payload).eq('id', id)
  if (!first.error) return { error: '' }
  const retry = await supabase.from('invoices').update(base).eq('id', id)
  return { error: retry.error ? retry.error.message : '' }
}
