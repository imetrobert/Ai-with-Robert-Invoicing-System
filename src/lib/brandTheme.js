import { useSyncExternalStore } from 'react'

// The app's look follows the business being worked on: 'all', 'seniors' or 'business'.
// It is applied as <html data-brand="..."> (the colours live in src/index.css under :root[data-brand=...]),
// remembered between visits, and read by the navbar so it can show the right logo.
const KEY = 'dashboardBrandView'
const VALID = ['all', 'seniors', 'business', 'hub']
const listeners = new Set()

function initial() {
  try { const v = localStorage.getItem(KEY); return VALID.includes(v) ? v : 'all' } catch { return 'all' }
}
let current = initial()
if (typeof document !== 'undefined') document.documentElement.dataset.brand = current

// persist: true when the person chose it on the dashboard; false when it just follows the invoice on screen.
export function setBrandTheme(id, persist = false) {
  const next = VALID.includes(id) ? id : 'all'
  if (persist) { try { localStorage.setItem(KEY, next) } catch { /* storage unavailable */ } }
  if (next === current) return
  current = next
  if (typeof document !== 'undefined') document.documentElement.dataset.brand = next
  listeners.forEach(l => l())
}

export function useBrandTheme() {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    () => current,
    () => 'all'
  )
}
