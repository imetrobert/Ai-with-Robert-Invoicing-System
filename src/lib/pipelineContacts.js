// Every contact the toolkit knows about, whatever stage of the sales pipeline it is in (2027-01-02).
//
// The toolkit (toolkit.aiwithrobert.com, repo aiwithrobert-toolkit) keeps one row per saved session in the shared
// Supabase table toolkit_sessions, and the person behind it in that row's data.lead. A lead carries the pipeline stage
// in lead.status, the free-text contact line in lead.contact ("Name · email · phone", or the organization first when
// the form collected one), and lead.archived when it was deleted from the Leads screen.
//
// The invoice import used to offer only website inquiries and waitlist sign-ups that had not become a lead yet, so a
// contact already moved along the pipeline (called, booked, proposal, won, invoiced) was never offered. This module
// turns every non-archived session into an importable contact, at any stage, and merges it with the website rows
// without showing the same person twice.

// The toolkit's own stage labels (LEAD_LABEL in aiwithrobert-toolkit/index.html). Keep them equal.
export const STAGE_LABEL = {
  new: 'New lead',
  checked: 'Check done',
  waiting: 'On waitlist',
  contacted: 'Invited to call',
  booked: 'Call booked',
  proposal: 'Proposal sent',
  won: 'Won',
  after: 'After-session follow-up',
  lost: 'Lost',
}

const EMAIL = /[^\s·,;]+@[^\s·,;]+\.[^\s·,;]+/
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/

function isoDate(v) {
  const d = new Date(v)
  return isNaN(d) ? '' : d.toISOString()
}

// One importable contact per saved toolkit session that carries a lead. Nothing is filtered by stage: a lead in any
// stage, including Lost, is a contact the owner may want to invoice. Archived leads (deleted in the toolkit) are left
// out, which is the one thing the toolkit uses that word for.
export function pipelineContacts(sessions) {
  const out = []
  for (const row of sessions || []) {
    const data = (row && row.data) || row || {}
    const lead = (row && row.lead) || data.lead
    if (!lead || lead.archived) continue
    const contact = String(lead.contact || '')
    const email = (contact.match(EMAIL) || [''])[0].toLowerCase()
    const phone = (contact.match(PHONE) || [''])[0]
    const pieces = contact.split('·').map(s => s.trim()).filter(Boolean)
    const name = String(data.name || pieces.find(p => !EMAIL.test(p) && !PHONE.test(p)) || '').trim().slice(0, 80)
    const organization = String(lead.org || '').trim().slice(0, 120)
    if (!name && !email && !phone) continue
    const stage = String(lead.status || 'new')
    out.push({
      id: 'lead-' + (row.id || email || name),
      owner: String(row.user_id || ''),
      source: 'Toolkit',
      site: data.brand === 'seniors' ? 'seniors' : 'business',
      language: data.lang === 'fr' ? 'fr' : 'en',
      name,
      organization,
      email,
      phone,
      stage,
      stageLabel: STAGE_LABEL[stage] || 'Lead',
      created_at: isoDate(lead.at || data.created || row.created) || '',
    })
  }
  return out
}

// The pipeline contacts first, then the website rows the toolkit has not turned into a lead yet.
// The same person can now appear twice in the pipeline: the toolkit saves a session under whichever account is signed
// in, so a session created by one account and later synced by another exists as two rows with the same email. Only one
// is offered, preferring the row owned by the account doing the asking, then the newest. A website row whose email is
// already offered is dropped too. Newest first.
export function mergeContactRows(pipeline, websiteRows, myUid) {
  const byEmail = new Map()
  const noEmail = []
  for (const c of pipeline || []) {
    const e = String(c.email || '').toLowerCase()
    if (!e) { noEmail.push(c); continue }
    const cur = byEmail.get(e)
    if (!cur) { byEmail.set(e, c); continue }
    const mine = !!myUid && c.owner === myUid
    const curMine = !!myUid && cur.owner === myUid
    if (mine && !curMine) { byEmail.set(e, c); continue }
    if (mine === curMine && String(c.created_at || '') > String(cur.created_at || '')) byEmail.set(e, c)
  }
  const seen = new Set(byEmail.keys())
  const rest = (websiteRows || []).filter(r => {
    const e = String(r.email || '').toLowerCase()
    return !e || !seen.has(e)
  })
  return [...byEmail.values(), ...noEmail, ...rest]
    .sort((a, b) => (String(a.created_at || '') < String(b.created_at || '') ? 1 : -1))
}
