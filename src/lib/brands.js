// Brand configuration: the LOOK of a document (logo, colours, number sequence, service catalog). Who sends it
// (names, address, NEQ) is a business profile kept in the database (see docs/business-profiles.md). Never type a
// street address or phone number in this file: the repo is public.
//
// To add another brand: add an entry here, to the database check on invoices.brand, and a logo in public/logos/.

const BASE = import.meta.env.BASE_URL || '/'

export const CONTACT = {
  email:   'invoices@aiwithrobert.com',
}

export const BRANDS = {
  seniors: {
    id: 'seniors',
    label: 'Seniors',
    name: 'AI With Robert',
    tagline: 'AI & Technology Training for Seniors',
    taglineFr: 'Formation en IA et en technologie pour aînés',
    website: 'seniors.aiwithrobert.com',
    logo: `${BASE}logos/seniors.png`,
    numberPrefix: 'AWR-',            // AWR-YYYYMM-001
    navy: '#11304C',
    accent: '#3FA7E0',               // sky
    accentText: '#1F77AE',           // sky, text-safe
    tint: '#EAF5FC',
  },
  business: {
    id: 'business',
    label: 'Business',
    name: 'AI With Robert',
    tagline: 'AI Consulting & Automation for Small Business',
    taglineFr: 'Conseil et automatisation en IA pour petites entreprises',
    website: 'biz.aiwithrobert.com',
    logo: `${BASE}logos/business.png`,
    numberPrefix: 'AWR-B-',          // AWR-B-YYYYMM-001
    navy: '#11304C',
    accent: '#C9A227',               // gold
    accentText: '#8A6D0B',           // gold, text-safe
    tint: '#FBF6E6',
  },
  // The sole proprietorship itself: neutral navy, text-only header.
  hub: {
    id: 'hub',
    label: 'Hub',
    name: 'AI With Robert',
    tagline: '',
    taglineFr: '',
    website: 'aiwithrobert.com',
    logo: null,
    numberPrefix: 'AWR-H-',          // AWR-H-YYYYMM-001
    navy: '#11304C',
    accent: '#94A3B8',               // slate
    accentText: '#475569',
    tint: '#F1F5F9',
  },
}

export const DEFAULT_BRAND = 'seniors'
// The two client-facing businesses (the hub is listed only once it is used).
export const BRAND_LIST = [BRANDS.seniors, BRANDS.business]

// Accepts an invoice row, a brand id, or nothing. Unknown/missing -> seniors,
// which is what every invoice created before the brand column existed is.
export function brandOf(x) {
  const id = typeof x === 'string' ? x : x?.brand
  return BRANDS[id] || BRANDS[DEFAULT_BRAND]
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '')
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}

// Inline CSS variables so a themed invoice document picks up its brand's
// colours without touching the rest of the app.
export function brandCssVars(brand) {
  return { '--navy': brand.navy, '--blue': brand.accentText, '--blue-light': brand.accent, '--blue-pale': brand.tint }
}
