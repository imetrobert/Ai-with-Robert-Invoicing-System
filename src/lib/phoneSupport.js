// Phone support: $20 for the first 15 minutes, then $25 for each further 15 minutes started,
// capped at 4 hours ($395). To change the price, change the numbers here and in the wording below.
export const PHONE_FIRST = 20
export const PHONE_NEXT = 25
export const PHONE_CAP_MINUTES = 240

// rates = { first, next } replaces the regular prices (a client's own rates).
export function phoneAmount(minutes, rates = {}) {
  const { first = PHONE_FIRST, next = PHONE_NEXT } = rates
  const m = Math.min(minutes, PHONE_CAP_MINUTES)
  if (!(m > 0)) return 0
  return Math.round((first + next * Math.max(0, Math.ceil((m - 15) / 15))) * 100) / 100
}

// The breakdown printed as the line's description.
export function phoneDescription(minutes, lang = 'en', rates = {}) {
  if (!(minutes > 0)) return ''
  const { first = PHONE_FIRST, next = PHONE_NEXT } = rates
  const fr = lang === 'fr'
  const num = n => Number.isInteger(n) ? String(n) : fr ? n.toFixed(2).replace('.', ',') : n.toFixed(2)
  const capped = minutes > PHONE_CAP_MINUTES
  const extra = Math.max(0, Math.min(minutes, PHONE_CAP_MINUTES) - 15)
  const total = phoneAmount(minutes, rates)
  const extraCost = Math.round((total - first) * 100) / 100
  let text = fr
    ? `${minutes} minute${minutes > 1 ? 's' : ''} : les 15 premières à ${num(first)} $`
    : `${minutes} minute${minutes > 1 ? 's' : ''}: first 15 at $${num(first)}`
  if (extra === 15) text += fr ? `, puis 15 de plus à ${num(next)} $` : `, then 15 more at $${num(next)}`
  else if (extra > 0) text += fr
    ? `, puis ${extra} de plus à ${num(next)} $ par tranche de 15 minutes entamée (${num(extraCost)} $)`
    : `, then ${extra} more at $${num(next)} per 15 minutes started ($${num(extraCost)})`
  if (capped) text += fr ? ` ; plafonné à 4 heures (${num(total)} $)` : `; capped at 4 hours ($${num(total)})`
  return text
}
