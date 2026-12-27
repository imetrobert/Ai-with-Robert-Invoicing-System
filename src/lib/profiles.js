// Reading and saving business profiles (tables legal_entities, business_profiles; access: invoicing app only).
import { supabase } from './supabase'
import { LEGACY_ISSUER, normalizeNeq, neqProblem } from './issuer'
import { taxNumbersProblem } from './taxNumbers'

// "The database step has not been done yet" (missing table or function), as opposed to a passing error.
const notInstalled = e => !!e && (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(e.code) || /does not exist|could not find/i.test(e.message || ''))

export async function fetchProfiles() {
  const [p, e] = await Promise.all([
    supabase.from('business_profiles').select('*').order('created_at', { ascending: true }),
    supabase.from('legal_entities').select('*').order('created_at', { ascending: true }),
  ])
  const error = p.error || e.error
  if (error) return { available: false, error: notInstalled(error) ? '' : error.message, profiles: [], entities: [] }
  return { available: true, error: '', profiles: p.data || [], entities: e.data || [] }
}

// Who a saved invoice is from. Throws on a passing error so a document is never made with the wrong sender.
export async function fetchIssuer(invoiceId) {
  const { data, error } = await supabase.rpc('invoice_issuer_for', { p_id: invoiceId })
  if (error) {
    if (notInstalled(error)) return LEGACY_ISSUER
    throw new Error('Could not load the sender details: ' + error.message)
  }
  return data || LEGACY_ISSUER
}

const clean = (row, keys) => Object.fromEntries(keys.map(k => [k, typeof row[k] === 'string' ? row[k].trim() : row[k]]))
const ENTITY_KEYS = ['label', 'owner_name', 'neq', 'address_line', 'city', 'province', 'postal_code', 'country', 'private_notes', 'filing_reference', 'tax_registered', 'gst_number', 'qst_number']
export const PROFILE_KEYS = ['entity_id', 'brand', 'label', 'operating_name', 'legal_name_en', 'legal_name_fr', 'tagline_en', 'tagline_fr', 'footer_en', 'footer_fr', 'website', 'email', 'phone', 'display_mode', 'active', 'is_default']

export async function saveEntity(entity) {
  const problem = neqProblem(entity.neq) || (!entity.is_primary && taxNumbersProblem({ gst: entity.gst_number || '', qst: entity.qst_number || '' }))
  if (problem) return { error: problem }
  if (!entity.is_primary && entity.tax_registered && !String(entity.gst_number || '').trim()) return { error: 'Enter the GST/HST number before turning tax on.' }
  const row = clean(entity, ENTITY_KEYS)
  row.neq = normalizeNeq(row.neq) || null
  row.updated_at = new Date().toISOString()
  const q = entity.id
    ? supabase.from('legal_entities').update(row).eq('id', entity.id)
    : supabase.from('legal_entities').insert([row])
  const { error } = await q
  return { error: error ? error.message : '' }
}

export async function saveProfile(profile) {
  const row = clean(profile, PROFILE_KEYS)
  row.updated_at = new Date().toISOString()
  if (!row.active) row.is_default = false
  // Only one default is allowed, so clear the old one first.
  if (row.is_default) {
    const q = supabase.from('business_profiles').update({ is_default: false }).eq('is_default', true)
    const { error } = await q
    if (error) return { error: error.message }
  }
  const { error } = profile.id
    ? await supabase.from('business_profiles').update(row).eq('id', profile.id)
    : await supabase.from('business_profiles').insert([row])
  return { error: error ? error.message : '' }
}

// Address and phone printed on invoices made before profiles existed. Locking makes them permanent.
export async function fetchLegacyContact() {
  const { data, error } = await supabase.from('invoice_settings').select('legacy_address, legacy_phone, legacy_locked').eq('id', 1).maybeSingle()
  if (error) return null
  return { address: data?.legacy_address || '', phone: data?.legacy_phone || '', locked: !!data?.legacy_locked, lockedOnLoad: !!data?.legacy_locked }
}
export async function saveLegacyContact(c) {
  if (c.locked && !c.address.trim()) return { error: 'Enter the address before locking it.' }
  const { error } = await supabase.from('invoice_settings').upsert({ id: 1, legacy_address: c.address.trim(), legacy_phone: c.phone.trim(), legacy_locked: c.locked })
  return { error: error ? error.message : '' }
}
