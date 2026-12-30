// Client savings on one invoice line. A line priced at a client rate carries standard_amount (the regular
// price for the whole line). The charged amount stays the client rate; nothing here changes any total.
const cents = n => Math.round((Number(n) || 0) * 100) / 100

export function lineAmount(line) {
  const people = line.service_id === 'group-workshop' ? (parseFloat(line.people) || 1) : 1
  return cents(people * (parseFloat(line.quantity) || 1) * (parseFloat(line.rate) || 0))
}

// { regular, charged, saved } when the line saved the client money, otherwise null.
export function savingsOf(line) {
  if (line?.standard_amount === undefined || line?.standard_amount === null) return null
  const regular = cents(line.standard_amount), charged = lineAmount(line), saved = cents(regular - charged)
  return saved > 0 ? { regular, charged, saved } : null
}

export const totalSavings = lines => cents((lines || []).reduce((sum, l) => sum + (savingsOf(l)?.saved || 0), 0))
