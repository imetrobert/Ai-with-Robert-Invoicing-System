# Common edits — recipes (invoices.aiwithrobert.com)

Deploy = merge/push to `main` (`.github/workflows/deploy.yml`). Reload the app on the phone after a deploy (a cached phone keeps
the old code). Weekly safety net: the "Checks" workflow runs `scripts/check_money.mjs` (tax and numbering rules) and
`scripts/check_prices.py` (Business prices equal the website); a red run means something drifted. Run either by hand from
GitHub > Actions > Checks > Run workflow.

## Change a Business price
1. Change the website first (see the Business repo `docs/common-edits.md`: Pricing section, llms.txt, FAQ, `ba-math-text`).
2. Here: `src/lib/services.js`, `BUSINESS_SERVICES`, the `rate:` of that line (and its `name`/`description` if the wording changed).
3. The toolkit's `FX_PRICE` (repo aiwithrobert-toolkit, `index.html`) must also match.
4. Run Checks; it must be green.

## Change a Seniors price
`src/lib/services.js`, `SERVICES` (rates $60 online, $65 in-home, $275 Starter, $500 Complete, $35 per person). Also change the Seniors site
(see that repo's `docs/common-edits.md`) so both agree. Invoices already created keep their saved line items.

## Add a service to the quick-add list
Copy one block in `SERVICES` (Seniors) or `BUSINESS_SERVICES` (Business): unique `id`, `name`, `description`, `rate`, `unit` (`flat|hour|person|month`), `unitLabel`.
Rate x Quantity is the line total; each line stays editable on the invoice.

## Reword anything the client sees (PDF, public page, email)
`src/lib/i18n.js`: change the EN and FR strings together. The in-app admin screens stay English.
The file is small (about 6 KB): read it whole from its raw link and write one change file with two FIND/REPLACE blocks, the EN line and the FR line (each key appears once per language, e.g. `    thanks: '...'`). Inside single quotes write a French apostrophe as `\'` or switch the line to double quotes; the robot builds the app and refuses the change if a quote is broken.

## Change brand colours, logo or tagline
`src/lib/brands.js` (logos in `public/logos/`). Email header banners are images (Gmail dark mode inverts HTML): rebuild the four banner pictures:
GitHub, **Actions**, **Rebuild email banners**, **Run workflow** (merge the colour or wording change first). It needs no computer. If the pictures really change it pushes the branch `bot/email-banners` and prints a link in the run summary (GitHub does not let Actions open the PR itself): open the link, tap Create pull request, check the four pictures under Files changed, merge, wait for Deploy, reload the app in Safari. If nothing changed the run says "already up to date" and makes no branch.

## Tax rates or invoice numbers
`src/lib/invoiceUtils.js`: `getProvinceTaxRate` (QC 14.975 = GST 5 + QST 9.975, ON 13, Atlantic 15, others 5), `generateInvoiceNumber`
(Seniors `AWR-YYYYMM-001`, Business `AWR-B-YYYYMM-001`). After any change run `node scripts/check_money.mjs`.

## Email sending
`src/lib/emailService.js` (EmailJS; the template Subject must stay `{{subject}}`). Quota is 200 per cycle, resets on the 10th; the log is
`src/lib/emailLog.js` + table `email_send_log`.

## A new database field or table
Migration file in `supabase/migrations/` WITH the Data API grants (copy `20261110210000_add_email_send_log.sql`), run it by hand in the Supabase
SQL editor BEFORE deploying, then update `supabase/schema.sql`. For a new invoice field also: `InvoiceForm.jsx`, the three renderers
(`pdfGenerator.js`, `InvoicePublic.jsx`, `InvoiceView.jsx`) and `invoice_public_v` if the client page needs it.

## Import a lead into an invoice
`src/components/LeadImport.jsx` and `importLead()` in `InvoiceForm.jsx` read the websites' `site_inquiries` and `waitlist_requests` tables (owned by the toolkit repo).

## Monthly (5 minutes)
See `RUNBOOK.md`: export a CSV backup, check the EmailJS quota card, confirm Keep-Alive is green.

## Usual services pre-fill (new invoice)
Picking a client (or a Business company) in the new-invoice form fills the service lines from that client's last 5 invoices of the same brand: only services that
appear on EVERY one of them, with their most common quantity, people and rate (a tie goes to the newest). It only runs on a new invoice whose lines are still empty, so
it never overwrites anything typed, and every line stays editable. Logic: `src/lib/usualServices.js` (tested by `scripts/check_usual_services.mjs`, run by Checks);
wiring: `prefillUsualServices()` in `InvoiceForm.jsx`. To change how many invoices count, edit `USUAL_LOOKBACK`.

## "Import a contact" list (new invoice)
`src/components/LeadImport.jsx` lists every contact the toolkit knows about, whatever stage of the sales pipeline it is in, plus the website inquiries and waitlist sign-ups
that have not become a lead yet. The pipeline contacts come from the toolkit's own sessions (table `toolkit_sessions`, the lead inside `data`): the stage is read from
`lead.status` and shown on the line, an archived lead is left out, and a lead in any other stage, won and lost included, is offered. A website row whose email is already in
the pipeline is not offered twice. Logic: `src/lib/pipelineContacts.js` (tested by `scripts/check_pipeline_import.mjs`, run from `check_usual_services.mjs` so the robot's
check line covers it); wiring: `load()` in `LeadImport.jsx`. If the toolkit table cannot be read, the list falls back to the website rows not archived.

### Lead to invoice handoff
The toolkit's Won lead card has "Create invoice" (`#/invoice/new?brand=..&lead_name=..&lead_email=..&lead_org=..&lead_lang=..`). `applyLeadParams()` in `InvoiceForm.jsx` reads those (run once, after the client list loads):
a returning client (same email) gets saved address and usual services; a new one gets the name, email, company and language, and a suggested service line from their latest `site_inquiries` row (`suggestServiceIds`).
Change the parameter names in both repos together (toolkit `invoiceUrl()` in index.html).

## Tax registration (GST/QST numbers, charging tax, remitting)
Everything is in the app, no file to edit. Migration `20261203120000_tax_settings_and_remittances.sql` (run by hand first, then deploy).
1. **Tax Settings** page (navbar, or a link on Tax Summary). Switches: "I am registered and charge GST/QST" (off = no tax charged by default and nothing printed), "Show my tax numbers on invoices", and "Do both brands use the same numbers?" (one shared set, or separate Seniors and Business sets; both sets stay saved when you switch). Number shapes are checked: GST/HST `123456789 RT0001`, QST `1234567890 TQ0001`. Leave QST blank if registered for GST/HST only.
2. When registered, a NEW invoice starts with tax ON (for that brand) and a "Show my tax numbers on this invoice" switch; either can be changed per invoice. Each invoice that charges tax keeps a COPY of the numbers (`invoices.gst_number`, `qst_number`, `show_tax_numbers`), so changing the settings never alters old invoices. The copy prints in the PDF footer, client invoice page and email footer (`invoiceTaxNumbers` in `src/lib/taxNumbers.js`; labels there too). Editing an old invoice that charged tax before you were registered does not add numbers unless tax is on and you are registered.
3. **Tax collected and remitted** page: tax on Sent and Paid invoices (CRA = GST/HST, Revenu Quebec = QST) minus the payments you record (date, amount, period, confirmation number). Shows "still owed" or "overpaid". With separate numbers it shows one block per brand and each payment is recorded "for" a brand. It is a simple tally: it does not subtract tax paid on purchases (input tax credits); remittance periods and deadlines are not tracked.
4. Checks: `node scripts/check_remittances.mjs` (tally and number printing) and `node scripts/check_due_and_export.mjs` (number format).
5. Source of truth for who may register: see the $30,000 checklist below. Never turn the switch on before you hold a number.

## Sales are nearing $30,000: register for GST/QST (checklist)
Why this exists: while taxable sales stay at or under $30,000 (the "small supplier" limit, counted over any single calendar quarter and the four quarters before it), registering for GST/QST is NOT required, and nothing in the app warns you when you cross the line. Crossing it without registering is a legal problem, so check on purpose. Source: Revenu Quebec, "Small Suppliers" and "How to Register for the GST and QST" (revenuquebec.ca). General information, not tax advice: confirm with Revenu Quebec or an accountant.
1. Every quarter (Jan, Apr, Jul, Oct): open Tax Summary, pick the last four quarters, and read the "Taxable" total with both brands included (both brands bill under one master business, so they count together).
2. Over about $22,000 in that period: start the registration. Apply for the QST BEFORE the sale that takes you over $30,000 (Revenu Quebec: "Registering for the GST and QST", online on Mon dossier / Clic Revenu); GST (CRA) within 30 days of that sale. Registering for QST also registers GST.
3. When you get the numbers, follow "Tax registration" above (type them on the Tax Settings page).
4. Turn on "I am registered and charge GST/QST" on the Tax Settings page; new invoices then start with tax on (Quebec = GST+QST 14.975%). Before you are registered, leave it OFF: the invoice then says "GST/QST/HST not applicable at this time." and charges no tax. Never charge tax without a number.
5. Prices on the websites already say "before GST/QST", so no wording change is needed.
Voluntary registering earlier is allowed but you must then charge tax on every sale and stay registered at least one year; not recommended while sales are small.

## Register the business name with the REQ (Registraire des entreprises)
Why: a sole proprietor who trades under a name that is not their own first and last name must register it with the Registraire des entreprises (REQ). "AI with Robert" is a trade name, so this applies whatever the revenue. Separate from GST/QST (see the checklist above). Sources: quebec.ca "About the Registration of an Enterprise" and the REQ 2026 fee schedule (RE-101). General information, not legal advice: confirm with Entreprises Quebec (1 800 644-0075).
- Cost (2026): $41 to register, then a $41 annual registration fee, entered on line 438 of the personal Quebec return. The annual updating declaration is free. You receive a NEQ (Quebec enterprise number).
- Done online at quebec.ca (search "Registraire des entreprises" > register a sole proprietorship). Registration is due within 60 days of starting to operate under the name (secondary source; confirm with the REQ).
- Privacy: the register is public. Before filing, ask Entreprises Quebec how to register without showing a home address (Robert does not publish his home address anywhere).
- The NEQ is not a tax number: do NOT type it on the Tax Settings page.

## Due dates, overdue and reminders
- `invoices.due_date` (date, optional) and `invoices.reminded_at`; migration `supabase/migrations/20261127120000_add_due_date_and_reminders.sql` (run by hand first, then deploy).
- New invoices default to Net 15 (`DEFAULT_TERMS_DAYS` in `src/lib/invoiceUtils.js`); the form has a terms picker (`PAYMENT_TERMS`) and an editable date. Old invoices have no due date and never show as overdue.
- Overdue = status Sent + due date before today (Eastern): `daysOverdue()` / `isOverdue()`. Dashboard: red banner, "Overdue" status filter, red tag on the card. Invoice page: "Send reminder" button (sent invoices only) uses `sendInvoiceEmail(invoice, { reminder: true })`, wording keys `reminder*` and `amountOverdue` in `src/lib/i18n.js` (EN + FR), counts toward the EmailJS quota.
- The due date prints on the PDF, client page and email only while the invoice is unpaid.

## Accountant export
Tax Summary screen: choose year, period (full year or a quarter, by service date) and what to include, then "Accountant CSV". Logic: `src/lib/accountantExport.js` (summary per brand + both brands, then one row per invoice with GST, HST and QST split; opens in Excel with accents). Tax split per invoice: `getTaxBreakdown()` in `invoiceUtils.js` (shared with the on-screen Tax Summary). Tested by `scripts/check_due_and_export.mjs`.

## Partial payments, monthly repeat, duplicate (added 2026-12-02)
- **Partial payments:** recorded on the invoice page ("Payments received"), stored in `invoices.payments`.
  Rules in `src/lib/payments.js` (an invoice marked Paid by hand always counts as fully paid). When some
  money came in, the PDF, client page and email show "Invoice total / Amount paid / Balance due"
  (EN/FR keys `invoiceTotal`, `amountPaid`, `balanceDue`, `balanceDueCad` in `src/lib/i18n.js`).
- **Monthly repeat:** "Repeat monthly" on an invoice sets `repeat_monthly` and `repeat_next`. On that date
  the dashboard shows it under "Ready to repeat"; "Create draft" opens `#/invoice/new?from=<id>&repeat=1`
  and, once saved, moves the original's `repeat_next` a month on (`src/lib/recurring.js`).
- **Duplicate:** the Duplicate button opens `#/invoice/new?from=<id>` (`copyFrom()` in `InvoiceForm.jsx`):
  same client, services, discount, tax and notes; new number, today's date, Draft; payments never copied.
- **Reminders** stay manual (the "Send reminder" button). Automatic reminders were built and removed on 2026-12-02 at Robert's request; the unused `invoice_settings` table and `auto_reminded_at` column were left in the database (harmless).
- Checks: `node scripts/check_payments.mjs`.

## Business expenses (sole proprietor, Quebec)
- Page `/expenses` (`src/components/Expenses.jsx`): Expenses, Mileage and Year summary tabs. All maths is in `src/lib/expenses.js`; test `node scripts/check_expenses.mjs`.
- Add or rename a category: edit `CATEGORIES` in `expenses.js` (id, label, federal T2125 line) AND the `category` check list in the migration/schema (run the change in Supabase). Meals are halved by the `meals` id; car costs are prorated by the `vehicle` id.
- Receipt photos go to the private Supabase bucket `receipts` (5 MB cap, shrunk to about 1600 px on the phone); viewed by 2-minute signed links. Deleting an expense deletes its photo.
- "I am registered for GST/QST" ticks per expense: ticked = tax is claimed back (not part of the cost); unticked = tax counts as part of the cost. Before registering, leave it unticked.
- Equipment over about $500 uses the `capital` category: it is listed but not deducted (capital cost allowance is the accountant's job).
- Year summary revenue = paid invoices by service date; tax collected = sent and paid invoices. Not tax advice; keep receipts 6 years.
