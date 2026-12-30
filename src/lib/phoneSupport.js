// Phone support: $20 for the first 15 minutes, then $25 for each further 15 minutes started,
// capped at 4 hours ($395). To change the price, change the numbers here and in the wording below.
export const PHONE_FIRST = 20
export const PHONE_SECOND = 25   // the second block on its own, so a client can have $15, $15, then $20
export const PHONE_NEXT = 25
export const PHONE_CAP_MINUTES = 240

// rates = { first, second, next } replaces the regular prices (a client's own rates). `second` defaults to
// `next`, which is exactly the old two-tier behaviour: the second block costs what every later block costs.
export function phoneAmount(minutes, rates = {}) {
  const { first = PHONE_FIRST, next = PHONE_NEXT } = rates
  const second = rates.second === undefined || rates.second === null ? next : rates.second
  const m = Math.min(minutes, PHONE_CAP_MINUTES)
  if (!(m > 0)) return 0
  const blocks = Math.ceil(m / 15)
  const amount = first + (blocks >= 2 ? second : 0) + Math.max(0, blocks - 2) * next
  return Math.round(amount * 100) / 100
}

// The breakdown printed as the line's description.
export function phoneDescription(minutes, lang = 'en', rates = {}) {
  if (!(minutes > 0)) return ''
  const { first = PHONE_FIRST, next = PHONE_NEXT } = rates
  const second = rates.second === undefined || rates.second === null ? next : rates.second
  const fr = lang === 'fr'
  const num = n => Number.isInteger(n) ? String(n) : fr ? n.toFixed(2).replace('.', ',') : n.toFixed(2)
  const capped = minutes > PHONE_CAP_MINUTES
  const cappedMinutes = Math.min(minutes, PHONE_CAP_MINUTES)
  const blocks = Math.ceil(cappedMinutes / 15)
  const total = phoneAmount(minutes, rates)
  let text = fr
    ? `${minutes} minute${minutes > 1 ? 's' : ''} : les 15 premières à ${num(first)} $`
    : `${minutes} minute${minutes > 1 ? 's' : ''}: first 15 at $${num(first)}`
  if (second !== next) {
    // Three tiers: the second block has its own price, then every block after it costs `next`.
    if (blocks >= 2) text += fr ? `, les 15 suivantes à ${num(second)} $` : `, second 15 at $${num(second)}`
    if (blocks > 2) text += fr
      ? `, puis ${num(next)} $ par tranche de 15 minutes entamée (${num(total)} $)`
      : `, then $${num(next)} per 15 minutes started ($${num(total)})`
  } else {
    const extra = Math.max(0, cappedMinutes - 15)
    const extraCost = Math.round((total - first) * 100) / 100
    if (extra === 15) text += fr ? `, puis 15 de plus à ${num(next)} $` : `, then 15 more at $${num(next)}`
    else if (extra > 0) text += fr
      ? `, puis ${extra} de plus à ${num(next)} $ par tranche de 15 minutes entamée (${num(extraCost)} $)`
      : `, then ${extra} more at $${num(next)} per 15 minutes started ($${num(extraCost)})`
  }
  if (capped) text += fr ? ` ; plafonné à 4 heures (${num(total)} $)` : `; capped at 4 hours ($${num(total)})`
  return text
}
