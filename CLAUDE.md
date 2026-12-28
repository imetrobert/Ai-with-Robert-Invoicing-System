# invoices.aiwithrobert.com — working guide

React 18 + Vite + Supabase + jsPDF + EmailJS. Static SPA on GitHub Pages
(`HashRouter`, `base: '/'`), used from an iPhone. Read this first; do not
re-explore the repo. For any change, open only the file(s) named below.

## Hard rules

- **Supabase tables belong to this repo.** Every new table or migration must
  include explicit Data API grants in the same file (`grant ... to authenticated`,
  `grant all ... to service_role`, plus sequence grants). Supabase no longer
  auto-grants new public tables. Copy the pattern from
  `supabase/migrations/20261110210000_add_email_send_log.sql`.
- **Migrations are run by hand** in the Supabase SQL editor *before* deploying
  the app. After adding one, also update `supabase/schema.sql` (it is a snapshot
  of the live database, kept current, not a history).
- Never hardcode keys. Build-time env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `VITE_EMAILJS_*` (GitHub Actions secrets). This app makes no AI API calls.
- Seniors and Business are run by one sole proprietorship (no corporation). Who sends an invoice (names,
  address, NEQ) is a **business profile** in the database; `brand` is only the look and number series.
  Invoice numbers: Seniors `AWR-YYYYMM-001`, Business `AWR-B-YYYYMM-001`, Hub `AWR-H-YYYYMM-001`.
- The repo is public: never type a street address, phone number or NEQ into code, tests or docs.
- Client-facing documents (PDF, public page, email) support EN and Quebec FR;
  the in-app admin UI stays English.
- Deploy = merge to `main` (`.github/workflows/deploy.yml`). A phone with a
  cached old app keeps sending the old email layout until it reloads.

## Where things live (edit only what you need)

| Task | File |
|------|------|
| Brand colours, logo, tagline, number prefix | `src/lib/brands.js` (logos in `public/logos/`) |
| Business profiles, NEQ, display names, old-invoice address, frozen sender (read `docs/business-profiles.md`) | page `src/components/Profiles.jsx` (route `/profiles`), rules `src/lib/issuer.js`, data `src/lib/profiles.js`, on-screen header `IssuerHeader.jsx`; test `node scripts/check_profiles.mjs` |
| Client-facing wording EN/FR, fr-CA formatting | `src/lib/i18n.js` |
| Money, dates, GST/QST (5% / 9.975%), invoice numbering | `src/lib/invoiceUtils.js` |
| Service catalog and rates, EN and FR | `src/lib/services.js` (`BUSINESS_SERVICES` = Business price list, keep equal to the Pricing section on biz.aiwithrobert.com and FX_PRICE in the toolkit; every item needs `nameFr` and `descriptionFr` or the checks fail; Hub invoices list both catalogs) |
| PDF layout | `src/lib/pdfGenerator.js` |
| Email sending (EmailJS; template Subject is `{{subject}}`) | wording and layout `src/lib/emailTemplate.js`, sending `src/lib/emailService.js` |
| EmailJS quota log (200 per cycle, resets on the 10th) | `src/lib/emailLog.js` + table `email_send_log` |
| Email header banners (images, because Gmail dark mode inverts HTML) | `scripts/build_email_banners.py` (Pillow) writes `public/logos/email-<brand>-<lang>.png`; if colours, logos or wording change, run Actions, **Rebuild email banners** (makes a branch and a link in the run summary; you tap Create pull request; no computer needed) |
| GST/QST registration (switch, numbers shared or per brand, show/hide on invoices) | the app's **Tax Settings** page (`TaxSettings.jsx`, `src/lib/taxSettings.js`, table `invoice_settings`); numbers are copied onto each invoice that charges tax (`invoiceTaxNumbers` in `src/lib/taxNumbers.js`). Tax paid to CRA / Revenu Quebec: **Tax collected and remitted** page (`TaxRemittances.jsx`, `src/lib/remittances.js`, table `tax_remittances`). Recipe "Tax registration" in `docs/common-edits.md` |
| Due dates, overdue, reminders, accountant CSV | `invoiceUtils.js` (`daysOverdue`), `emailService.js` (`reminder`), `accountantExport.js`; recipes in `docs/common-edits.md` |
| Supabase client | `src/lib/supabase.js` |
| Partial payments (`invoices.payments`), balance due on PDF / client page / email | `src/lib/payments.js`; payments panel in `InvoiceView.jsx` |
| Monthly repeat ("Repeat monthly", dashboard "Ready to repeat") and Duplicate (`#/invoice/new?from=<id>`) | `src/lib/recurring.js`, `copyFrom()` in `InvoiceForm.jsx` |
| Business expenses, receipt photos (private bucket `receipts`), mileage log, year summary and accountant CSV (federal T2125 lines; sole proprietor) | `src/lib/expenses.js` (all the maths, categories, CSV), page `src/components/Expenses.jsx` (route `/expenses`), tables `expenses`, `mileage_trips`, `vehicle_years`; test `node scripts/check_expenses.mjs` |
| Import a lead into a new invoice (reads the websites' `site_inquiries` and `waitlist_requests` tables from the toolkit repo's migrations; fills client, brand, language and a suggested service line) | `src/components/LeadImport.jsx` + `importLead()` in `InvoiceForm.jsx` |

## Components (line counts are large; grep the function, do not read whole files)

| File | Lines | What | Find with |
|------|-------|------|-----------|
| `src/App.jsx` | ~60 | Router + auth gate. Routes: `/login`, `/`, `/invoice/new`, `/invoice/:id`, `/invoice/:id/edit`, `/invoice/public/:token`, `/tax-summary`, `/tax-settings`, `/tax-remittances`, `/profiles`, `/expenses` | `grep -n "Route " src/App.jsx` |
| `Dashboard.jsx` | ~730 | Invoice list, All/Seniors/Business toggle (Hub appears once a Hub invoice exists), filters, CSV export, EmailJS quota card | `grep -n "^function\|^  async function\|^  function" ...` |
| `InvoiceForm.jsx` | ~970 | Create/edit: issued-by profile, brand + language selectors, line items, discounts, autocomplete | same |
| `InvoiceView.jsx` | ~400 | Internal single-invoice view (send, mark paid, PDF) | |
| `InvoicePublic.jsx` | | Client link, no login (uses RPC `invoice_by_token`) | |
| `TaxSummary.jsx` | ~415 | GST/QST report; combines both brands | `getTaxBreakdown` |
| `Profiles.jsx`, `IssuerHeader.jsx` | ~200, ~30 | Business profiles page (linked from Tax Settings and the desktop bar); sender header on screen | |
| `Login.jsx`, `Navbar.jsx` | small | Auth screen; top bar plus, on phones (720px and under), a bottom tab bar (Invoices, Expenses, New, Tax, Settings) | |
| `src/index.css` | | All styles (`.navbar-*` etc.). The brand theme (Seniors sky, Business gold, Both neutral) is the last block, `:root[data-brand=...]`, driven by `src/lib/brandTheme.js`; the "Large touch UI" block after it sets the big text, 48px buttons/fields and the phone tab bar (to resize everything, change the values there) (set by the dashboard switcher and by the invoice on screen; navbar logo follows it) | grep the class |

Surveys are NOT in this app any more: they moved to the toolkit (Surveys screen, `survey_responses` table).

## Database (see `supabase/schema.sql`)

`invoices` (has `brand`, `client_company`, `language`, `view_token`, `email_log`, `profile_id`, `issuer_snapshot`,
`issuer_locked`), `legal_entities` (column is `address_line`), `business_profiles`, `invoice_settings`,
view `invoice_public_v`, RPCs `invoice_by_token`, `invoice_issuer_for`, `increment_invoice_view`,
`increment_invoice_pdf_download`, and `email_send_log` (survives invoice deletion).
The business-profiles objects are live but not yet in `supabase/schema.sql`; their contract is in `docs/business-profiles.md`.
RLS: `invoices` and the profile tables are for accounts with the invoicing app only; anon reaches data only through the RPC/view.

## Cheap-edit habits

Recipes for the likely edits are in `docs/common-edits.md`. Safety checks: `node scripts/check_money.mjs` (tax, discounts, invoice numbers) and
`python3 scripts/check_prices.py` (Business rates equal biz.aiwithrobert.com), `node scripts/check_due_and_export.mjs` (due dates, accountant CSV, tax number format), `node scripts/check_payments.mjs` (partial payments, monthly repeat), `node scripts/check_remittances.mjs` (tax collected vs remitted, tax-number printing), `node scripts/check_expenses.mjs` (expenses, vehicle share, credits); the weekly "Checks" workflow runs both.


- Wording change on a client document: `src/lib/i18n.js` only (EN + FR together).
- Payment terms: there is no fixed "payment terms" paragraph. The terms picker (Net 15, Net 30, ...) is `PAYMENT_TERMS` in `src/lib/invoiceUtils.js` (internal, sets the due date); payment instructions are typed per invoice in the Notes field (printed under NOTES). Fixed client wording such as `thanks`, `questions`, `notes`, `dueDate`, `totalDue` is in `i18n.js`; to add a standing line to every invoice, add a new key in both `en` and `fr` there and print it in `pdfGenerator.js`, `InvoicePublic.jsx` and `InvoiceView.jsx`.
- Colour/logo change: `src/lib/brands.js`, merge it, then Actions, **Rebuild email banners**, open the link in the run summary, create the PR and merge it.
- New field on invoices: migration (with grants) + `supabase/schema.sql` +
  `invoice_public_v` if the client page needs it + `InvoiceForm.jsx` + the three
  document renderers (PDF, `InvoicePublic.jsx`, `InvoiceView.jsx`).
- Keep-alive: `.github/workflows/keep-alive.yml` pings Supabase daily so the free
  tier does not pause. Leave it enabled. `keepalive-commit.yml` makes a tiny commit on the 1st and 15th so GitHub never pauses it (no manual commit needed).
- `README.md` is setup documentation for a fresh install; it is not needed for
  routine changes.

If something breaks (red check, failed run, no access): `docs/if-something-breaks.md` (open it first).

Decisions and history (why things are the way they are; read only when asked why or before reversing a decision): `docs/HISTORY.md`.

## Free Claude (raw links only)
Big files are cut into ~25 KB pieces in `docs/chunks/` (index: `docs/chunks/INDEX.md`, rebuilt on every push by the "Chunks for free Claude" workflow). Never fetch a file over 30 KB whole: open the index, then only the piece you need. Edit the real file, never `docs/chunks/`.

## Handing Robert a fix (change files)
Never ask Robert to hand-edit a file on his iPhone. Give the fix as ONE change file (format and rules:
https://raw.githubusercontent.com/imetrobert/aiwithrobert-root/main/docs/CHANGE-FILES.md) and tell him to create it in this
repo as `changes/SHORT-NAME.txt`. The "Apply change file" workflow applies it all-or-nothing, runs this repo's checks
(`node scripts/check_money.mjs && node scripts/check_due_and_export.mjs && node scripts/check_usual_services.mjs && node scripts/check_payments.mjs && node scripts/check_remittances.mjs && node scripts/check_expenses.mjs`), commits and restarts the build. Copy FIND text from the current file (or its docs/chunks piece), never from memory.
