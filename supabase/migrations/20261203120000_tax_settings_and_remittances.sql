-- 2026-12-03: tax registration settings, tax numbers kept on each invoice, and a record of tax remitted.
--   invoice_settings gains: tax_registered (the switch; false = no tax charged by default), show_tax_numbers (print the
--     numbers on customer-facing invoices by default), tax_shared (true = one set of numbers for both brands, false =
--     each brand has its own), gst_number / qst_number (the shared set) and seniors_* / business_* (the separate sets).
--   invoices gain gst_number / qst_number / show_tax_numbers: a copy of the numbers at the time the invoice charged tax
--     (and whether to print them), so an old invoice never shows a number it was not issued under.
--   tax_remittances (new): one row per payment of GST/HST to the CRA ('cra') or QST to Revenu Quebec ('rq');
--     brand is null for the shared set, or 'seniors' / 'business' when the brands have separate numbers.
--     It has explicit Data API grants (Supabase no longer adds them) and a policy that only people with
--     access to the invoicing app pass.
--   The client view gains gst_number and qst_number (appended at the end, so the view can be replaced in place).
-- Run this in the Supabase SQL editor (or through the Supabase AI assistant) BEFORE deploying the app.

alter table public.invoice_settings add column if not exists tax_registered boolean not null default false;
alter table public.invoice_settings add column if not exists show_tax_numbers boolean not null default true;
alter table public.invoice_settings add column if not exists tax_shared boolean not null default true;
alter table public.invoice_settings add column if not exists gst_number text not null default '';
alter table public.invoice_settings add column if not exists qst_number text not null default '';
alter table public.invoice_settings add column if not exists seniors_gst_number text not null default '';
alter table public.invoice_settings add column if not exists seniors_qst_number text not null default '';
alter table public.invoice_settings add column if not exists business_gst_number text not null default '';
alter table public.invoice_settings add column if not exists business_qst_number text not null default '';

alter table public.invoices add column if not exists gst_number text;
alter table public.invoices add column if not exists qst_number text;
alter table public.invoices add column if not exists show_tax_numbers boolean not null default true;

create table if not exists public.tax_remittances (
  id           uuid primary key default gen_random_uuid(),
  agency       text not null check (agency in ('cra', 'rq')),
  brand        text check (brand in ('seniors', 'business')),
  paid_on      date not null,
  amount       numeric(12,2) not null check (amount >= 0),
  period_label text,
  reference    text,
  notes        text,
  created_at   timestamptz not null default now()
);

alter table public.tax_remittances enable row level security;
grant select, insert, update, delete on table public.tax_remittances to authenticated;
grant all on table public.tax_remittances to service_role;
revoke all on table public.tax_remittances from anon;   -- belt and braces: RLS already hides every row from anon
drop policy if exists "invoicing app only" on public.tax_remittances;
create policy "invoicing app only" on public.tax_remittances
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
    payments,
    gst_number,
    qst_number,
    show_tax_numbers
   from invoices;

revoke all on table public.invoice_public_v from anon, authenticated, public;
grant all on table public.invoice_public_v to service_role;

notify pgrst, 'reload schema';
