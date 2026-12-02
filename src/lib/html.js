// Text typed into the app (client name, descriptions, notes) goes into the HTML email. Escape it so a
// "<" or "&" can't break the layout, and keep line breaks (payment instructions are often several lines).
export function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
export function textToHtml(s) {
  return escapeHtml(s).replace(/\r?\n/g, '<br>')
}
