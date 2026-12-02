// Monthly repeat (2026-12-02): an invoice with repeat_monthly is offered again on repeat_next.
// Tested by scripts/check_payments.mjs.
export function nextMonthly(dateStr, day) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const want = day || d
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(want, last)).padStart(2, '0')}`
}
export function dueForRepeat(inv, today) {
  return !!(inv && inv.repeat_monthly && inv.repeat_next && inv.repeat_next <= today)
}
