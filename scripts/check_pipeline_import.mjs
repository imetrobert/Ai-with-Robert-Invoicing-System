// Checks the invoice import's contact list. Run: node scripts/check_pipeline_import.mjs
// The point of the 2027-01-02 change: every lead the toolkit knows about is offered, at any pipeline stage, not only
// the website rows that never became a lead.
import { pipelineContacts, mergeContactRows, STAGE_LABEL } from '../src/lib/pipelineContacts.js'

export function run() {
  const bad = []
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

  // A session as the app reads it: the JSON paths pulled out of data.
  const row = (id, lead, extra = {}) => ({ id, name: String(lead.contact || '').split('·')[0].trim(), brand: 'business', lang: 'en', created: 1767225600000, lead, ...extra })
  const lead = (status, contact, more = {}) => ({ status, contact, ...more })

  const won = row('s1', lead('won', 'Dana Roy · dana@example.com · 514-555-0111'))
  const booked = row('s2', lead('booked', 'Sam Lee · sam@example.com'))
  const lost = row('s3', lead('lost', 'Kim Park · kim@example.com'))
  const archived = row('s4', lead('won', 'Old Lead · old@example.com', { archived: true }))
  const phoneOnly = row('s5', lead('contacted', 'Luc Tremblay · 514 555 0199'))
  const noLead = { id: 's6', name: 'no lead', brand: 'seniors', lang: 'fr', created: 1767225600000 }

  const got = pipelineContacts([won, booked, lost, archived, phoneOnly, noLead])
  eq('one contact per non-archived lead, every stage', got.map(c => c.name), ['Dana Roy', 'Sam Lee', 'Kim Park', 'Luc Tremblay'])
  eq('a won lead is offered (this is the fix)', got[0].stageLabel, 'Won')
  eq('a booked lead is offered', got[1].stageLabel, 'Call booked')
  eq('a lost lead is still a contact', got[2].stageLabel, 'Lost')
  eq('the archived lead is left out', got.some(c => c.email === 'old@example.com'), false)
  eq('email is read from the contact line', got[0].email, 'dana@example.com')
  eq('phone is read from the contact line', got[3].phone.replace(/\D/g, ''), '5145550199')
  eq('a phone-only lead is offered', got[3].email, '')
  eq('brand maps to the invoice site', got[0].site, 'business')
  eq('seniors brand maps to seniors', pipelineContacts([{ ...won, brand: 'seniors' }])[0].site, 'seniors')
  eq('language passes through', pipelineContacts([{ ...won, lang: 'fr' }])[0].language, 'fr')
  eq('the toolkit label is copied, not invented', STAGE_LABEL.after, 'After-session follow-up')
  eq('the old data-wrapped shape still works', pipelineContacts([{ id: 'x', data: { name: 'Ann', brand: 'seniors', lead: { status: 'new', contact: 'Ann · ann@example.com' } } }])[0].email, 'ann@example.com')
  eq('a session with no lead is ignored', pipelineContacts([noLead]), [])

  // The same session saved under two accounts (2027-01-02): the toolkit stamps ownership with the signed-in account,
  // so a lead created by one account and synced by another exists twice, with the same email.
  const uidA = 'aaaaaaaa-0000-0000-0000-000000000001'
  const uidB = 'bbbbbbbb-0000-0000-0000-000000000002'
  const dupOld = { id: 'lead-x', owner: uidA, source: 'Toolkit', site: 'business', name: 'Michael Battah', email: 'michael@example.com', stage: 'won', stageLabel: 'Won', created_at: '2026-12-27T12:00:00Z' }
  const dupNew = { id: 'lead-x', owner: uidB, source: 'Toolkit', site: 'business', name: 'Michael Battah', email: 'michael@example.com', stage: 'won', stageLabel: 'Won', created_at: '2026-12-27T12:00:00Z' }
  const newerOther = { id: 'lead-y', owner: uidB, source: 'Toolkit', site: 'business', name: 'Michael Battah', email: 'michael@example.com', stage: 'proposal', stageLabel: 'Proposal sent', created_at: '2027-01-01T12:00:00Z' }
  eq('the same person under two accounts is offered once', mergeContactRows([dupOld, dupNew], [], uidA).length, 1)
  eq('the signed-in account keeps its own row', mergeContactRows([dupOld, dupNew], [], uidA)[0].owner, uidA)
  eq('the other account keeps its own row', mergeContactRows([dupOld, dupNew], [], uidB)[0].owner, uidB)
  eq('with no session yet, the newest row wins', mergeContactRows([dupOld, newerOther], [], '')[0].created_at, '2027-01-01T12:00:00Z')
  eq('a contact with no email is never collapsed', mergeContactRows([{ id: 'a', name: 'A', email: '', created_at: '2026-01-01T00:00:00Z' }, { id: 'b', name: 'B', email: '', created_at: '2026-01-02T00:00:00Z' }], [], uidA).length, 2)

  const website = [
    { id: 1, name: 'Dana Roy', email: 'dana@example.com', site: 'business', source: 'Inquiry', created_at: '2026-12-30T12:00:00Z' },
    { id: 2, name: 'New Person', email: 'new@example.com', site: 'seniors', source: 'Waitlist', created_at: '2026-12-31T12:00:00Z' },
  ]
  const merged = mergeContactRows(got, website, '')
  eq('a website row for someone already in the pipeline is not offered twice', merged.filter(c => c.email === 'dana@example.com').length, 1)
  eq('a website row with no lead yet is still offered', merged.some(c => c.email === 'new@example.com'), true)
  eq('newest first', merged[0].email, 'new@example.com')

  return bad
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const bad = run()
  if (bad.length) { console.log('PROBLEMS:\n - ' + bad.join('\n - ')); process.exit(1) }
  console.log('OK: the invoice import offers every pipeline contact, at any stage, once')
}
