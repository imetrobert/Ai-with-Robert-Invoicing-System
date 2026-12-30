# History and decisions (for free Claude)

Read this only to learn WHY something is the way it is, or before reversing a decision. The current rules and recipes are in `CLAUDE.md` and `docs/common-edits.md`; always open the real file before editing. Condensed on 2026-12-01 from Robert's working notes. This repo is public, so no personal, financial or account details are kept here. When a significant change is made, add one dated line at the end.

## What this is
invoices.aiwithrobert.com (repo imetrobert/Ai-with-Robert-Invoicing-System): React + Vite + Supabase + jsPDF + EmailJS invoicing app built for iPhone (HashRouter on GitHub Pages). Makes no AI API calls (survey tooling moved to the toolkit on 2026-11-11).

## Decisions and why
- Both brands bill under the AIWithRobert master corp; numbers `AWR-YYYYMM-001` (Seniors) and `AWR-B-YYYYMM-001` (Business). Client documents are EN and Quebec FR; admin UI English.
- Name reads "AI With Robert" (capital W) everywhere client-facing since 2026-11-29; email banners are PNG images (Gmail dark mode inverts HTML) built by scripts/build_email_banners.py or the manual "Rebuild email banners" workflow (compares pixels, pushes branch bot/email-banners, never writes to main).
- BUSINESS_SERVICES mirrors the Business site pricing; keep equal to the site and the toolkit's FX_PRICE.
- Lead handoff: "Import a lead" reads site_inquiries and waitlist_requests (hides leads deleted or archived in the toolkit); the toolkit's "Create invoice" opens #/invoice/new with brand, lead_name, lead_email, lead_org, lead_lang. Picking a returning client pre-fills their usual service lines.
- Due dates (default Net 15), overdue banner, "Send reminder" email, Accountant CSV on Tax Summary (2026-11-27). GST/QST numbers go in src/lib/taxNumbers.js (blank prints nothing). Tax can be turned off per invoice (gst_enabled); invoice then reads "GST/QST/HST not applicable at this time". docs/common-edits.md has the registration checklist for when sales near the small-supplier threshold, and a REQ business-name note.
- jsPDF upgraded to 4.x with identical output verified; Dependabot ignores React major upgrades; react-router advisory left (needs v7, private app).
- Checks: scripts/check_money.mjs, check_prices.py, check_due_and_export.mjs, check_usual_services.mjs; Checks workflow weekly, never blocks deploy. Deploy = merge to main. A phone with a cached old app keeps the old email layout until it reloads.
- Not built: partial payments, credit notes, recurring invoices.
- 2026-12-01: new invoice can open with a toolkit quote filled in: URL parameters quote=<service-id>*<qty>,... and discount=<dollars> (bundle saving, applied as a fixed-amount discount), read by quoteLines() and applyQuoteDiscount() in src/components/InvoiceForm.jsx next to applyLeadParams(). Rates always come from BUSINESS_SERVICES; unknown ids are skipped. Sent by the toolkit's fxQuoteParams(). If a BUSINESS_SERVICES id is renamed, update fxQuoteParams in the toolkit too.

## 2026-12-02: audit fixes
- New invoice: if its number was taken by another save since the form opened (second tab or device), the save takes the next free number and retries, instead of failing with "duplicate key".
- Invoice numbers use the month in Montreal time (`todayET`), not the device clock.
- Emailing a Draft now marks it Sent, so overdue tracking and the reminder button apply to it.
- Email: client name, service names, descriptions and notes are HTML-escaped and keep their line breaks (`src/lib/html.js`); the client page and the internal view keep line breaks in Notes too. The PDF already did.
- `scripts/check_money.mjs` checks the escaping. No database change.

## 2026-12-02: partial payments, monthly repeat, automatic reminders, duplicate
- Partial payments (invoices.payments; balance due on PDF, client page and email, EN/FR), monthly repeat (repeat_monthly, repeat_next; dashboard "Ready to repeat"), Duplicate button, automatic reminders (invoice_settings switch; weekday workflow "Payment reminders", one reminder per invoice).
- Fixed: the dashboard never loaded due_date, so the overdue banner, filter and tags could not appear. Outstanding and overdue amounts now count what is still owed.
- Email layout moved to src/lib/emailTemplate.js so the app and the reminder job send the same email.
- Migration supabase/migrations/20261202120000_payments_recurring_reminders.sql (columns, invoice_settings with grants and has_app_access(invoicing) policy, client view adds payments). Run before deploying.
- Local builds need placeholder VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, or the build silently drops the whole app (the missing-settings check throws at load).
- 2026-12-02 (later): automatic reminders removed at his request (workflow, script, dashboard switch). Reminders stay manual. The unused invoice_settings table and auto_reminded_at column stay in the database, harmless.

## 2026-12-02: change-file robot
- Fixes from free Claude now arrive as change files pasted into changes/ (guide: docs/CHANGE-FILES.md in aiwithrobert-root). .github/workflows/apply-changes.yml calls the shared robot, which runs this repo's checks and restarts its build/deploy workflows. Robert never hand-edits code on the iPhone.

## 2026-12-03: tax registration in the app
- He is not registered yet but wants to start charging and remitting GST/QST in the app if he grows. Built: Tax Settings page (registered switch, show/hide numbers switch, one shared set of numbers or separate Seniors and Business sets), numbers copied onto each invoice that charges tax (so old invoices never change), per-invoice show/hide, and a Tax collected and remitted page (record payments to the CRA and Revenu Quebec, shows still owed). Migration 20261203120000 (grants included). Numbers moved out of src/lib/taxNumbers.js (TAX_NUMBERS kept blank). Test: scripts/check_remittances.mjs. Not built: input tax credits, filing periods and deadlines.
- 2026-12-03 (same PR): UI revamp. The app now takes on the brand being worked on: Seniors = sky blue, Business = gold, Both = neutral navy with a sky/gold line. src/lib/brandTheme.js sets <html data-brand> (dashboard switcher persists it in localStorage dashboardBrandView; invoice view and form follow the invoice's brand), index.css last block holds the colours, navbar shows the brand logo and name, dashboard has three brand tiles plus a brand header (logo, tagline, New Invoice). Colours only come from CSS variables, so a brand colour change stays in brands.js and the data-brand block in index.css. No data or invoice-document change.

## 2026-12-03: larger phone UI
- He found the app hard to manage on a phone and asked for larger buttons, navigation and text, more elegant. Done: base text 17px, buttons and fields at least 48px tall, larger toggles and checkboxes, inline text sizes under 14px raised by about 2px in the in-app screens (not the client-facing invoice page, which keeps its document sizing), Playfair headings, and on phones (720px and under) a fixed bottom tab bar (Invoices, a raised New button, Tax, Settings) with Sign Out kept at the top right; wide screens keep the top links. The values are in the "Large touch UI" block at the end of src/index.css and Navbar.jsx. No data change.

## 2026-12-03: business expenses for a future sole proprietorship
Goal: after retirement the business should bring in about $1.5K net a month, filed as a Quebec sole proprietor (federal T2125 + Quebec TP-80-V). Added an Expenses page (receipt photos in a private bucket, GST/QST paid, 50% meals, business-use %), a mileage log with yearly total km (car costs prorated by business km / total km), a year summary (revenue, deductible expenses, net income, GST/QST collected minus claimed back) and an accountant CSV. Kept lean on purpose: no bank feeds, no capital cost allowance, no instalment calculators.

## 2026-12-03: "no access" screen
- An account signed in without a grant for this app used to see an empty app (the database already hid all data through has_app_access). The app now checks has_app_access on sign-in and shows a "no access" message with Sign out instead (React apps: src/components/AccessGate.jsx wrapping the signed-in routes; Claims: enterApp() in index.html). The public invoice link stays open. Found when the separate administrator login (platform admin only, no app grants) opened the ETF app empty.
- 2026-12-03: new .github/workflows/red-log.yml: when any workflow here fails, the shared robot in aiwithrobert-root writes its error lines to docs/LAST-RED-RUN.md (free Claude reads that instead of Robert copying logs). Change files may use REPLACE ALL IN (same text in many files). The robot now builds the app (vite build) before keeping a change, so a broken quote or import is refused.
- 2026-12-04: Pages deploy tries a second time after 30 s when GitHub cannot see the uploaded site yet ("No artifacts named github-pages", seen twice in the marketplace repo).
- 2026-12-04: Dependabot now skips every major npm upgrade (a green build cannot prove invoice emails still send after an EmailJS major upgrade). Open pull request #45 (EmailJS 5) should be closed, not merged.
- 2026-12-05: "Clean merged branches" now also runs by itself every Sunday (same file in every repo) and never deletes restore/* branches; before, it only ran when tapped, so about 30 merged branches had piled up across the repos.
- 2026-12-05: first live change-file robot run in this repo (test from the final audit): applied, checked and committed by the robot.

## 2026-12-27: business profiles, NEQ, frozen sender
Added Business profiles (Settings): legal entity (owner, NEQ, address, private notes) shared by profiles (Hub, Seniors, Business), bilingual legal names, default profile, small-supplier enforcement (no tax unless registered), French catalog wording, sender frozen when an invoice leaves Draft, invoices limited to the invoicing app. Street address and phone removed from the code; they are typed in the app. Database step is applied through the Supabase AI assistant before the app; `supabase/schema.sql` does not include it yet. Why and how: `docs/business-profiles.md`.
- 2026-12-27: added the Business one-on-one consult ($175/hr, biz-consult-hourly) to the quick-add list, EN and FR, to match the website and the toolkit. No other rate changed.
- 2026-12-27: repo map in CLAUDE.md brought up to date (business profiles, routes, bilingual catalog, database objects, phone tabs).
- 2026-12-29: every client copy of an invoice (PDF, email, public page, on-screen) now shows a How to pay block under the totals, in the invoice's language.
- 2026-12-29: added two quick-adds on every brand: Phone support (by the minute; price in src/lib/phoneSupport.js) and a Credit line (negative amount, own label, tax worked out on the net).
- 2026-12-29: per-client pricing: a Clients page (#/clients) with rate rows and a phone call log, a draft invoice from unbilled calls, and a savings note on lines priced at a client rate. Needs migration 20261229_clients_and_client_rates.sql; client names, emails and prices live only in the database.
- 2026-12-29: a new invoice now starts with today's date in Montreal time as its service date (late in the evening it showed tomorrow).
- 2026-12-30 [Claude]: invoice email greeting now puts the client's company on its own line; removed the emoji from the payment status banner.
- 2026-12-30 [Claude]: a new invoice no longer opens on Hub from the remembered brand, the default profile or a client's earlier invoice, so it gets no AWR-H- number unless Hub is chosen.

- 2026-12-30: payment reminders worked out in the app (no job, no email alert). The dashboard shows a "Reminders due" section for sent, unpaid invoices that have reached a cadence day, each with Send reminder and Mark paid. Cadence defaults to 3, 10 and 20 days past due, editable in Tax settings (`reminder_cadence`). Sending records `reminded_at`, appends to `email_log` and sets `reminder_count`, so the invoice page reads "Reminder 2 of 3 · last sent 12 Dec". Mark paid records the remaining balance as a payment dated today (method Interac, editable on the invoice) instead of only flipping the status, so totals and exports agree. The rules live in `src/lib/reminderRules.js` with `scripts/check_reminders.mjs`; the database step is `supabase/migrations/20261230_reminder_cadence.sql`. Nothing is ever sent without a tap, and the app still works before that SQL is run (it falls back to the default cadence and skips `reminder_count`).

- 2026-12-30: a client rate now applies to a Custom Service line, stored by the name typed on the line, so a named service like "AI Tutoring Session" keeps its own rate on a new or duplicated invoice. The rate form offers Custom Service (by its name on the invoice); a custom line takes the client rate when its name matches and its price is empty, the standard price or already the client rate, and a price typed by hand is still kept. A line that is not using a rate the client has says so under the service name. No database change. Test: node scripts/check_clients.mjs (ten new cases).

- 2026-12-30: the invoice screen's click count now uses a pointer icon and says "clicks on the link, not email views" on the line itself (and in its hover title). The eye read as "seen". Nothing about the counter changed: it still counts the public invoice page loading.

- 2026-12-30: phone support gains a third tier: the second 15-minute block can have its own client rate, so a ladder like $15, $15, then $20 bills exactly as agreed (30 min $30, an hour $70, the 4-hour cap $310). The second-block price defaults to the old every-block-after price, so every existing client bills as before. New nullable column phone_calls.second_rate (migration 20261230150000, run before deploying) keeps a logged call's breakdown right. Tests: scripts/check_clients.mjs.
