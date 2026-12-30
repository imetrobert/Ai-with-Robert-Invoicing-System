-- 2026-12-30: reminder cadence and per-invoice reminder count.
-- The app works out which reminders are due when the dashboard loads: no job, no email alert.
-- reminder_cadence = the day counts past the due date (default 3, 10 and 20).
-- reminder_count = how many reminders have been sent on that invoice (shown as "Reminder 2 of 3").
-- No new table and no new policy: the existing table grants and the "invoicing app only" policy cover new columns.
-- Safe to run more than once. Run it in the Supabase SQL editor before using the new dashboard section.

alter table public.invoice_settings add column if not exists reminder_cadence int[] default '{3,10,20}';
alter table public.invoices add column if not exists reminder_count int default 0;

notify pgrst, 'reload schema';
