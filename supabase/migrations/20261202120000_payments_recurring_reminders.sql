-- 2026-12-02: partial payments, monthly repeat, automatic reminders.
--   payments       = list of payments received, e.g. [{"date":"2026-12-02","amount":300,"method":"Interac"}]
--                    (empty = none recorded; an invoice marked Paid with no payments is treated as fully paid)
--   repeat_monthly = this invoice is copied each month (the dashboard offers the copy on repeat_next)
--   repeat_next    = the service date of the next copy
--   auto_reminded_at = when the daily reminder job sent its one automatic reminder for this invoice
-- New table invoice_settings (one row): the on/off switch and the number of days after the due date
-- for automatic reminders. It has explicit Data API grants (Supabase no longer adds them) and a
-- policy that only people with access to the invoicing app pass.
-- The client view gains "payments" (appended at the end, so the view can be replaced in place).
-- Run this in the Supabase SQL editor (or through the Supabase AI assistant) BEFORE deploying the app.

alter table public.invoices add column if not exists payments jsonb not null default '[]'::jsonb;
alter table public.invoices add column if not exists repeat_monthly boolean not null default false;
alter table public.invoices add column if not exists repeat_next date;
alter table public.invoices add column if not exists auto_reminded_at timestamp with time zone;

create table if not exists public.invoice_settings (
  id             int primary key default 1 check (id = 1),
  auto_reminders boolean not null default false,
  reminder_days  int not null default 3 check (reminder_days between 1 and 60),
  updated_at     timestamptz not null default now()
);
insert into public.invoice_settings (id) values (1) on conflict (id) do nothing;

alter table public.invoice_settings enable row level security;
grant select, insert, update on table public.invoice_settings to authenticated;
grant all on table public.invoice_settings to service_role;
drop policy if exists "invoicing app only" on public.invoice_settings;
create policy "invoicing app only" on public.invoice_settings
  for all to authenticated
  using (public.has_app_access('invoicing'))
  with check (public.has_app_access('invoicing'));

create or replace view public.invoice_public_v
with (security_invoker = on) as
 select id,
    invoice_number,
    client_name,
    client_email,
    address_line1,
    address_line2,
    address_city,
    address_postal,
    province,
    service_date,
    created_at,
    services,
    subtotal,
    discount_type,
    discount_value,
    discount_amount,
    gst_enabled,
    gst_amount,
    total,
    notes,
    status,
    brand,
    client_company,
    language,
    due_date,
    payments
   from invoices;

revoke all on table public.invoice_public_v from anon, authenticated, public;
grant all on table public.invoice_public_v to service_role;

notify pgrst, 'reload schema';
