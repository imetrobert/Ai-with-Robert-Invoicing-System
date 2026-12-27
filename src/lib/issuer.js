// Who an invoice is from: business profiles, NEQ, display names, tax status. Pure functions (no browser or
// database) so scripts/check_profiles.mjs can test them.
//
// An "issuer" is the small object the database returns for an invoice (function invoice_issuer):
//   { legacy: true, address, phone }                       invoices made without a business profile
//   { v: 1, brand, operating_name, legal_name_en/fr, display_mode, tagline_en/fr, footer_en/fr, website, email,
//     phone, owner_name, neq, address_line, city, province, postal_code, country }
// For an issued invoice it is the frozen copy (invoices.issuer_snapshot). Private entity fields are never in it.
import { t, langOf } from './i18n.js'

export const DISPLAY_MODES = [
  { id: 'bilingual_stacked', label: 'French above English' },
  { id: 'fr_with_en_equiv', label: 'French (English)' },
  { id: 'fr_only', label: 'French only' },
  { id: 'en_only', label: 'English only' },
]
export const LEGACY_ISSUER = { legacy: true, address: '', phone: '' }

const s = v => String(v ?? '').trim()

// NEQ: 10 digits. A format check only, not proof that the Registraire issued it.
export const normalizeNeq = v => s(v).replace(/[\s-]/g, '')
export function neqProblem(v) {
  const n = normalizeNeq(v)
  return !n || /^\d{10}$/.test(n) ? '' : 'A NEQ has exactly 10 digits. Leave it blank until you receive it.'
}
export const neqPending = entity => !/^\d{10}$/.test(normalizeNeq(entity?.neq))

// The legal name line(s) for a profile, following its display mode (independent of the invoice language).
export function legalNames(issuer) {
  const fr = s(issuer?.legal_name_fr), en = s(issuer?.legal_name_en)
  const mode = issuer?.display_mode || 'bilingual_stacked'
  if (mode === 'fr_only') return [fr || en].filter(Boolean)
  if (mode === 'en_only') return [en || fr].filter(Boolean)
  if (!fr || !en || fr === en) return [fr || en].filter(Boolean)
  return mode === 'fr_with_en_equiv' ? [`${fr} (${en})`] : [fr, en]
}

export function addressText(i) {
  if (i?.legacy) return s(i.address)
  const region = [s(i?.province), s(i?.postal_code)].filter(Boolean).join('  ')
  const country = s(i?.country) && !['CA', 'CANADA'].includes(s(i.country).toUpperCase()) ? s(i.country) : ''
  return [s(i?.address_line), s(i?.city), region, country].filter(Boolean).join(', ')
}

// Everything a document prints about its sender, in the invoice's language. `brand` is the BRANDS entry
// (colours, logo, number series); `contactEmail` is the shared public invoicing address.
export function issuerView(issuer, brand, lang, contactEmail) {
  const l = langOf(lang)
  const forLine = brand.id === 'hub' ? '' : t(l, `for_${brand.id}`)
  if (!issuer || issuer.legacy) {
    return {
      legacy: true, name: brand.name, title: [brand.name], sub: '', forLine,
      tagline: l === 'fr' ? brand.taglineFr : brand.tagline,
      address: s(issuer?.address), phone: s(issuer?.phone), email: contactEmail, website: brand.website,
      neq: '', owner: '', ident: '', footerNote: '',
    }
  }
  const name = s(issuer.operating_name) || brand.name
  const names = legalNames(issuer)
  const title = names.length ? names : [name]
  const neqDigits = normalizeNeq(issuer.neq)
  const neq = /^\d{10}$/.test(neqDigits) ? t(l, 'neq', { num: neqDigits }) : ''
  const owner = s(issuer.owner_name) ? t(l, 'operatedBy', { name: s(issuer.owner_name) }) : ''
  return {
    legacy: false, name, title,
    sub: title.some(x => x.toLowerCase().includes(name.toLowerCase())) ? '' : name,
    forLine,
    tagline: s(l === 'fr' ? issuer.tagline_fr : issuer.tagline_en),
    address: addressText(issuer), phone: s(issuer.phone), email: s(issuer.email) || contactEmail,
    website: s(issuer.website), neq, owner,
    ident: [neq, owner].filter(Boolean).join('  ·  '),
    footerNote: s(l === 'fr' ? issuer.footer_fr : issuer.footer_en),
  }
}

// Tax status belongs to the legal entity. The primary entity (you) uses the Tax Settings page; any other
// entity has its own switch and numbers, so nothing is ever borrowed across entities.
export function taxStatus({ entity, taxSettings, brandId }) {
  if (!entity || entity.is_primary) {
    const n = taxSettings.shared ? taxSettings.nums.shared
      : (brandId === 'hub' ? { gst: '', qst: '' } : taxSettings.nums[brandId === 'business' ? 'business' : 'seniors'])
    return { registered: !!taxSettings.registered, show: taxSettings.show !== false, nums: n }
  }
  return { registered: !!entity.tax_registered, show: true, nums: { gst: s(entity.gst_number), qst: s(entity.qst_number) } }
}

// What must be filled in before a profile may be used on invoices.
export function activationProblems(profile, entity) {
  const missing = []
  if (!s(entity?.owner_name)) missing.push('legal owner name')
  if (!s(entity?.address_line)) missing.push('street address')
  if (!s(entity?.city)) missing.push('city')
  if (!s(entity?.province)) missing.push('province')
  if (!s(entity?.postal_code)) missing.push('postal code')
  if (!s(profile?.operating_name)) missing.push('operating name')
  if (!s(profile?.email)) missing.push('email')
  return missing
}

// The profile a new invoice starts with: the default when no business was asked for, else the active profile
// of that business (the default one first). null = no profile set up yet, so the old look is used.
export function pickProfile(profiles, brandId) {
  const active = (profiles || []).filter(p => p.active)
  if (!brandId) return active.find(p => p.is_default) || null
  const same = active.filter(p => p.brand === brandId)
  return same.find(p => p.is_default) || same[0] || null
}
