// Business profiles: NEQ, display names, NEQ hidden while pending, tax status per legal entity, French catalog
// wording that never overwrites typed text, matching EN/FR keys, and no street address or phone in the code.
// Run: node scripts/check_profiles.mjs   (made-up data only)
import { readFileSync, readdirSync } from 'node:fs'
import { neqProblem, neqPending, legalNames, issuerView, taxStatus, activationProblems, pickProfile, LEGACY_ISSUER } from '../src/lib/issuer.js'
import { SERVICES, BUSINESS_SERVICES, localizeLines, catalogText, getServices } from '../src/lib/services.js'
import { STRING_KEYS } from '../src/lib/i18n.js'

const bad = []
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

eq('blank NEQ allowed', neqProblem(''), '')
eq('10 digits', neqProblem('1111 111111'), '')
eq('9 digits refused', !!neqProblem('111111111'), true)
eq('letters refused', !!neqProblem('11111111AB'), true)
eq('pending when blank', neqPending({ neq: null }), true)
eq('not pending', neqPending({ neq: '1111111111' }), false)

const names = { legal_name_fr: 'Entreprise Exemple', legal_name_en: 'Example Business' }
eq('stacked', legalNames({ ...names, display_mode: 'bilingual_stacked' }), ['Entreprise Exemple', 'Example Business'])
eq('fr with en', legalNames({ ...names, display_mode: 'fr_with_en_equiv' }), ['Entreprise Exemple (Example Business)'])
eq('fr only', legalNames({ ...names, display_mode: 'fr_only' }), ['Entreprise Exemple'])
eq('en only', legalNames({ ...names, display_mode: 'en_only' }), ['Example Business'])

const brand = { id: 'seniors', name: 'AI With Robert', tagline: 'T', taglineFr: 'Tf', website: 'example.test' }
const issuer = { v: 1, operating_name: 'Example', owner_name: 'Personne Test', neq: null, address_line: '1 rue Exemple', city: 'Ville', province: 'QC', postal_code: 'A1A 1A1', country: 'CA', private_notes: 'SECRET' }
const pending = issuerView(issuer, brand, 'fr', 'a@example.test')
eq('pending NEQ never printed', JSON.stringify(pending).includes('NEQ'), false)
eq('private field never carried', JSON.stringify(pending).includes('SECRET'), false)
eq('address line', pending.address, '1 rue Exemple, Ville, QC  A1A 1A1')
eq('owner FR', pending.owner, 'Exploitée par Personne Test')
eq('NEQ FR', issuerView({ ...issuer, neq: '1111111111' }, brand, 'fr', '').neq, 'NEQ : 1111111111')
eq('NEQ EN', issuerView({ ...issuer, neq: '1111111111' }, brand, 'en', '').neq, 'NEQ: 1111111111')
eq('subtitle FR', pending.forLine, 'pour aînés')
eq('hub has no subtitle', issuerView(issuer, { ...brand, id: 'hub' }, 'fr', '').forLine, '')
const old = issuerView(LEGACY_ISSUER, brand, 'en', 'a@example.test')
eq('old invoice look', [old.legacy, old.title, old.tagline, old.neq, old.owner], [true, ['AI With Robert'], 'T', '', ''])

const tax = { registered: true, show: true, shared: true, nums: { shared: { gst: '111111111 RT0001', qst: '' }, seniors: {}, business: {} } }
eq('primary uses Tax settings', taxStatus({ entity: { is_primary: true }, taxSettings: tax, brandId: 'hub' }).nums.gst, '111111111 RT0001')
eq('other entity borrows nothing', taxStatus({ entity: { is_primary: false }, taxSettings: tax, brandId: 'seniors' }), { registered: false, show: true, nums: { gst: '', qst: '' } })
eq('hub has no separate set', taxStatus({ entity: null, taxSettings: { ...tax, shared: false }, brandId: 'hub' }).nums.gst, '')

eq('activation needs address', activationProblems({ operating_name: 'x', email: 'a@b.c' }, { owner_name: 'y' }).includes('street address'), true)
const list = [{ id: 1, brand: 'hub', active: true, is_default: true }, { id: 2, brand: 'seniors', active: true }, { id: 3, brand: 'business', active: false }]
eq('default profile', pickProfile(list).id, 1)
eq('brand profile', pickProfile(list, 'seniors').id, 2)
eq('inactive ignored', pickProfile(list, 'business'), null)

const all = [...SERVICES, ...BUSINESS_SERVICES]
eq('every catalog item has French', all.filter(s => !s.nameFr || (s.description && !s.descriptionFr)).map(s => s.id), [])
eq('hub catalog has both, custom once', getServices('hub').length, SERVICES.length + BUSINESS_SERVICES.length)
const svc = SERVICES[0]
const line = { service_id: svc.id, ...catalogText(svc, 'en') }
eq('default text follows to French', localizeLines([line], 'fr')[0].service_name, svc.nameFr)
eq('and back', localizeLines(localizeLines([line], 'fr'), 'en')[0].description, svc.description)
eq('typed text kept', localizeLines([{ ...line, description: 'My own words' }], 'fr')[0].description, 'My own words')
eq('custom line untouched', localizeLines([{ service_id: 'custom', service_name: 'Custom Service' }], 'fr')[0].service_name, 'Custom Service')

eq('EN and FR wording have the same keys', [...STRING_KEYS.en].sort(), [...STRING_KEYS.fr].sort())

// The repo is public: no Canadian postal code or (514)-style phone number in app code.
const root = new URL('../src/', import.meta.url)
for (const dir of ['lib/', 'components/']) {
  for (const f of readdirSync(new URL(dir, root))) {
    const text = readFileSync(new URL(dir + f, root), 'utf8')
    if (/\bH\d[A-Z] ?\d[A-Z]\d\b/.test(text) && !/placeholder="H3Z 2Y7"/.test(text)) bad.push(`postal code typed in src/${dir}${f}`)
    if (/\(\d{3}\) ?\d{3}-\d{4}/.test(text)) bad.push(`phone number typed in src/${dir}${f}`)
  }
}

if (bad.length) { console.log('PROBLEMS:\n - ' + bad.join('\n - ')); process.exit(1) }
console.log('OK: business profiles, NEQ, names, tax status and catalog wording behave as expected')
