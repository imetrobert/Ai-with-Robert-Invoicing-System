// Phone support: $20 for the first 15 minutes, then $25 for each further 15 minutes started,
// capped at 4 hours ($395). To change the price, change the numbers here and in the wording below.
export const PHONE_FIRST = 20
export const PHONE_NEXT = 25
export const PHONE_CAP_MINUTES = 240

export function phoneAmount(minutes) {
  const m = Math.min(minutes, PHONE_CAP_MINUTES)
  if (!(m > 0)) return 0
  return PHONE_FIRST + PHONE_NEXT * Math.max(0, Math.ceil((m - 15) / 15))
}

// The breakdown printed as the line's description.
export function phoneDescription(minutes, lang = 'en') {
  if (!(minutes > 0)) return ''
  const fr = lang === 'fr'
  const capped = minutes > PHONE_CAP_MINUTES
  const extra = Math.max(0, Math.min(minutes, PHONE_CAP_MINUTES) - 15)
  const extraCost = phoneAmount(minutes) - PHONE_FIRST
  let text = fr
    ? `${minutes} minute${minutes > 1 ? 's' : ''} : les 15 premières à ${PHONE_FIRST} $`
    : `${minutes} minute${minutes > 1 ? 's' : ''}: first 15 at $${PHONE_FIRST}`
  if (extra === 15) text += fr ? `, puis 15 de plus à ${PHONE_NEXT} $` : `, then 15 more at $${PHONE_NEXT}`
  else if (extra > 0) text += fr
    ? `, puis ${extra} de plus à ${PHONE_NEXT} $ par tranche de 15 minutes entamée (${extraCost} $)`
    : `, then ${extra} more at $${PHONE_NEXT} per 15 minutes started ($${extraCost})`
  if (capped) text += fr ? ` ; plafonné à 4 heures (${phoneAmount(minutes)} $)` : `; capped at 4 hours ($${phoneAmount(minutes)})`
  return text
}
