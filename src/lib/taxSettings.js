import { supabase } from './supabase'
import { taxNumbersProblem } from './taxNumbers'

// The one settings row (invoice_settings, id 1).
//   registered = charges tax by default; show = prints the numbers by default on customer-facing invoices;
//   shared = one set of numbers for both brands, otherwise each brand (seniors, business) has its own.
export const NO_TAX_SETTINGS = {
  registered: false, show: true, shared: true,
  nums: { shared: { gst: '', qst: '' }, seniors: { gst: '', qst: '' }, business: { gst: '', qst: '' } },
}

// The numbers that apply to a brand.
export function numbersFor(s, brand) {
  if (s.shared) return s.nums.shared
  if (brand === 'hub') return { gst: '', qst: '' }   // separate sets exist only for the two businesses
  return s.nums[brand === 'business' ? 'business' : 'seniors']
}

// Tax is charged by default for a brand only when registered AND that brand has a valid GST/HST number.
export function activeFor(s, brand) {
  const n = numbersFor(s, brand)
  return !!(s.registered && n.gst && !taxNumbersProblem(n))
}

const COLS = 'tax_registered, show_tax_numbers, tax_shared, gst_number, qst_number, seniors_gst_number, seniors_qst_number, business_gst_number, business_qst_number'
const t = v => (v || '').trim()

export async function fetchTaxSettings() {
  const { data, error } = await supabase.from('invoice_settings').select(COLS).eq('id', 1).maybeSingle()
  if (error) return { ...NO_TAX_SETTINGS, failed: true }
  if (!data) return NO_TAX_SETTINGS
  return {
    registered: !!data.tax_registered, show: data.show_tax_numbers !== false, shared: data.tax_shared !== false,
    nums: {
      shared:   { gst: t(data.gst_number),          qst: t(data.qst_number) },
      seniors:  { gst: t(data.seniors_gst_number),  qst: t(data.seniors_qst_number) },
      business: { gst: t(data.business_gst_number), qst: t(data.business_qst_number) },
    },
  }
}

export async function saveTaxSettings(s) {
  const sets = s.shared ? ['shared'] : ['seniors', 'business']
  for (const k of sets) {
    const problem = taxNumbersProblem(s.nums[k])
    if (problem) return { error: `${s.shared ? '' : (k === 'seniors' ? 'Seniors: ' : 'Business: ')}${problem}` }
  }
  if (s.registered) {
    const missing = sets.filter(k => !t(s.nums[k].gst))
    if (missing.length) return { error: 'Enter the GST/HST number before turning tax on.' }
  }
  const { error } = await supabase.from('invoice_settings').upsert({
    id: 1, tax_registered: s.registered, show_tax_numbers: s.show, tax_shared: s.shared,
    gst_number: t(s.nums.shared.gst), qst_number: t(s.nums.shared.qst),
    seniors_gst_number: t(s.nums.seniors.gst), seniors_qst_number: t(s.nums.seniors.qst),
    business_gst_number: t(s.nums.business.gst), business_qst_number: t(s.nums.business.qst),
    updated_at: new Date().toISOString(),
  })
  return { error: error ? error.message : '' }
}
