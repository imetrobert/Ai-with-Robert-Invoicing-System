-- Structure of this app's tables in Supabase project ipnajvgwtjrlecbqfwrh.
--
-- Captured from the live database on 2026-08-03, AFTER everything in
-- ./migrations/ had been applied. It is a snapshot of current state, not a
-- historical baseline — run it on an empty database and you get today's
-- structure directly, with no need to replay the migrations on top.
--
-- Why this file exists: none of this schema was ever in version control. It was
-- built by hand in the Supabase SQL editor over time, and the README used to
-- point at a `supabase-setup.sql` that has never existed in this repo. Losing
-- the Supabase project meant rebuilding from memory.
--
-- Reconstructed from catalog queries (pg_attribute, pg_constraint, pg_indexes,
-- pg_policies, pg_trigger, pg_get_functiondef, information_schema grants), not
-- from pg_dump — an iPhone was the only tool available. Function, trigger and
-- view bodies are verbatim; the table, grant and policy statements were written
-- from catalog output and are faithful but not byte-identical to the originals.
--
-- SCOPE: this app only. The Supabase project is shared with other apps, whose
-- tables (etf_*, job_*, profiles) are deliberately absent. `survey_responses` is
-- also absent: surveys now live in the toolkit (imetrobert/aiwithrobert-toolkit). This file is therefore
-- NOT a complete backup of the project.
--
-- Source database: PostgreSQL 17.6.

-- ─────────────────────────────────────────────────────────────────────────────
-- Table
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.invoices (
  id                 uuid                     not null default gen_random_uuid(),
  invoice_number     text                     not null,
  client_name        text                     not null,
  client_email       text,
  service_date       date                     not null,
  services           jsonb                    not null default '[]'::jsonb,
  subtotal           numeric(10,2)            not null default 0,
  discount_type      text                              default 'none'::text,
  discount_value     numeric(10,2)                     default 0,
  discount_amount    numeric(10,2)                     default 0,
  gst_enabled        boolean                           default false,
  gst_amount         numeric(10,2)                     default 0,
  total              numeric(10,2)            not null default 0,
  notes              text,
  status             text                              default 'draft'::text,
  created_at         timestamp with time zone          default now(),
  updated_at         timestamp with time zone          default now(),
  emailed_at         timestamp with time zone,
  province           text,
  address_line1      text,
  address_line2      text,
  address_city       text,
  address_postal     text,
  -- Client-facing link code. 122 bits of randomness; the tokenized viewer at
  -- /#/invoice/public/<view_token> resolves it through invoice_by_token below.
  view_token         uuid                              default gen_random_uuid(),
  view_count         integer                           default 0,
  first_viewed_at    timestamp with time zone,
  pdf_download_count integer                           default 0,
  -- Every send timestamp, not just the latest, so the dashboard's EmailJS quota
  -- tracker can count actual sends per cycle rather than distinct invoices.
  email_log          jsonb                    not null default '[]'::jsonb,
  -- Added 2026-11-10 (see migrations/20261110180000_add_brand_and_client_company.sql)
  brand              text                     not null default 'seniors'::text,
  client_company     text,
  -- Added 2026-11-10 (see migrations/20261110190000_add_invoice_language.sql)
  language           text                     not null default 'en'::text,
  -- Added 2026-11-27 (see migrations/20261127120000_add_due_date_and_reminders.sql)
  due_date           date,
  reminded_at        timestamp with time zone,
  -- Added 2026-12-02 (see migrations/20261202120000_payments_recurring_reminders.sql)
  payments           jsonb                    not null default '[]'::jsonb,
  repeat_monthly     boolean                  not null default false,
  repeat_next        date,
  auto_reminded_at   timestamp with time zone,
  constraint invoices_language_check check (language in ('en', 'fr')),
  constraint invoices_brand_check check (brand in ('seniors', 'business')),
  constraint invoices_pkey primary key (id),
  constraint invoices_invoice_number_key unique (invoice_number)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Indexes
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists idx_invoices_client_name on public.invoices using btree (client_name);
create index if not exists idx_invoices_created_at  on public.invoices using btree (created_at desc);
create index if not exists idx_invoices_status      on public.invoices using btree (status);
create index if not exists idx_invoices_brand       on public.invoices using btree (brand);

-- Added 2026-08-03. InvoicePublic.jsx takes data[0] rather than .single(), so
-- two rows sharing a token would silently render one client's invoice to
-- another. NULL tokens on drafts are unaffected — unique permits many NULLs.
create unique index if not exists invoices_view_token_key on public.invoices using btree (view_token);

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at trigger
-- ─────────────────────────────────────────────────────────────────────────────
--
-- Not SECURITY DEFINER, so the search_path hardening applied to the other
-- functions on 2026-08-03 does not apply here — it runs as the calling user.

create or replace function public.update_updated_at_column()
 returns trigger
 language plpgsql
as $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;

drop trigger if exists invoices_updated_at on public.invoices;
create trigger invoices_updated_at
  before update on public.invoices
  for each row execute function public.update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Grants and row level security
-- ─────────────────────────────────────────────────────────────────────────────
--
-- These table-level grants are Supabase's defaults for the public schema, not a
-- misconfiguration: anon and authenticated hold full DML privileges on every
-- table, and RLS is what actually gates access. Nothing anonymous can read or
-- write public.invoices, because the only policy below requires an
-- authenticated session and no anonymous policy exists.
--
-- NOTE, recorded and deliberately not acted on: the surviving policy grants
-- access to ANY authenticated account on this shared project, not only this
-- app's owner. That is known, is a real issue, and belongs to separate
-- cross-app authorization work — see ../SECURITY.md.

alter table public.invoices enable row level security;

grant select, insert, update, delete, truncate, references, trigger
  on table public.invoices to anon, authenticated, service_role;

drop policy if exists "Authenticated users only" on public.invoices;
create policy "Authenticated users only" on public.invoices
  as permissive
  for all
  to public
  using (auth.role() = 'authenticated'::text)
  with check (auth.role() = 'authenticated'::text);

-- ─────────────────────────────────────────────────────────────────────────────
-- Client-facing view
-- ─────────────────────────────────────────────────────────────────────────────
--
-- Fixes the column list a client may see. Excludes view_token, email_log,
-- emailed_at, view_count, first_viewed_at, pdf_download_count and updated_at.
--
-- security_invoker = on matters: without it a view runs with its owner's rights
-- and would read invoices with RLS bypassed, so PostgREST exposing it at
-- /rest/v1/invoice_public_v would re-open anonymous access to every invoice.
-- With it on, the view is subject to the caller's own RLS. invoice_by_token
-- still works because it is SECURITY DEFINER and runs as postgres, which owns
-- the table and is not forced under RLS.
--
-- The revoke is kept as well — belt and braces, not one replacing the other.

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

-- ─────────────────────────────────────────────────────────────────────────────
-- Functions
-- ─────────────────────────────────────────────────────────────────────────────
--
-- All three are SECURITY DEFINER with search_path pinned to 'public', 'pg_temp'.
-- pg_temp is listed last on purpose: when it is not listed at all, PostgreSQL
-- searches the temporary schema FIRST for relation names.
--
-- All three take the token as an ARGUMENT and compare with view_token::text.
-- That is the whole security model — RLS is evaluated per row and cannot see the
-- token in the URL or a filter on the request, so scoping expressed as a request
-- filter is scoping the caller can remove. See ../SECURITY.md.
--
-- increment_invoice_view once existed as both (token text) and (token uuid).
-- PostgREST resolves RPC arguments by name, not type, so the call was ambiguous
-- and click counting silently failed for two months. The uuid overload was
-- dropped on 2026-08-03; do not recreate it.

create or replace function public.increment_invoice_view(token text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
BEGIN
  UPDATE invoices
  SET
    view_count = COALESCE(view_count, 0) + 1,
    first_viewed_at = COALESCE(first_viewed_at, NOW())
  WHERE view_token::text = token;
END;
$function$;

create or replace function public.increment_invoice_pdf_download(token text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
BEGIN
  UPDATE invoices
  SET
    pdf_download_count = COALESCE(pdf_download_count, 0) + 1
  WHERE view_token::text = token;
END;
$function$;

create or replace function public.invoice_by_token(token text)
 returns setof invoice_public_v
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select v.*
  from public.invoice_public_v v
  where v.id in (
    select i.id from public.invoices i where i.view_token::text = token
  );
$function$;

revoke all on function public.invoice_by_token(text) from public;
grant execute on function public.invoice_by_token(text) to anon, authenticated;

-- Added 2026-11-10 (see migrations/20261110210000_add_email_send_log.sql)
-- Permanent email send log for the EmailJS quota tracker. Survives invoice deletion.
create table if not exists public.email_send_log (
  id             bigint generated always as identity primary key,
  sent_at        timestamptz not null default now(),
  invoice_number text,
  brand          text,
  recipient      text
);

create index if not exists email_send_log_sent_at_idx on public.email_send_log (sent_at);

alter table public.email_send_log enable row level security;

grant select, insert on table public.email_send_log to authenticated;
grant all on table public.email_send_log to service_role;
grant usage, select on sequence public.email_send_log_id_seq to authenticated;
grant all on sequence public.email_send_log_id_seq to service_role;

drop policy if exists "Authenticated users only" on public.email_send_log;
create policy "Authenticated users only" on public.email_send_log
  as permissive
  for all
  to authenticated
  using (auth.role() = 'authenticated'::text)
  with check (auth.role() = 'authenticated'::text);

-- Added 2026-12-02 (see migrations/20261202120000_payments_recurring_reminders.sql)
-- Automatic reminder switch and delay, one row.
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

notify pgrst, 'reload schema';

-- Added 2026-12-03 (see migrations/20261203120000_tax_settings_and_remittances.sql)
-- Tax registration settings, tax numbers copied onto each invoice that charges tax, and tax paid to the CRA / Revenu Quebec.
alter table public.invoice_settings add column if not exists tax_registered boolean not null default false;
alter table public.invoice_settings add column if not exists show_tax_numbers boolean not null default true;
alter table public.invoice_settings add column if not exists tax_shared boolean not null default true;
alter table public.invoice_settings add column if not exists gst_number text not null default '';
alter table public.invoice_settings add column if not exists qst_number text not null default '';
alter table public.invoice_settings add column if not exists seniors_gst_number text not null default '';
alter table public.invoice_settings add column if not exists seniors_qst_number text not null default '';
alter table public.invoice_settings add column if not exists business_gst_number text not null default '';
alter table public.invoice_settings add column if not exists business_qst_number text not null default '';

-- Added 2026-12-30 (see migrations/20261230_reminder_cadence.sql)
alter table public.invoice_settings add column if not exists reminder_cadence int[] default '{3,10,20}';
alter table public.invoices add column if not exists reminder_count int default 0;
alter table public.invoices add column if not exists gst_number text;
alter table public.invoices add column if not exists qst_number text;
alter table public.invoices add column if not exists show_tax_numbers boolean not null default true;
create table if not exists public.tax_remittances (
  id uuid primary key default gen_random_uuid(),
  agency text not null check (agency in ('cra', 'rq')),
  brand text check (brand in ('seniors', 'business')),
  paid_on date not null,
  amount numeric(12,2) not null check (amount >= 0),
  period_label text, reference text, notes text,
  created_at timestamptz not null default now()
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

-- ── Business expenses (migration 20261203150000_business_expenses.sql) ──
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  vendor text not null,
  description text,
  category text not null,   -- see src/lib/expenses.js CATEGORIES
  brand text check (brand in ('seniors', 'business')),
  amount_before_tax numeric(12,2) not null default 0,
  gst numeric(12,2) not null default 0,
  qst numeric(12,2) not null default 0,
  tax_recoverable boolean not null default false,
  business_use_pct numeric(5,2) not null default 100,
  payment_method text, receipt_path text, notes text,
  created_at timestamptz not null default now()
);
create table if not exists public.mileage_trips (
  id uuid primary key default gen_random_uuid(),
  trip_on date not null, from_place text, to_place text,
  purpose text not null, km numeric(8,1) not null,
  created_at timestamptz not null default now()
);
create table if not exists public.vehicle_years (
  year int primary key, total_km numeric(9,1) not null,
  odometer_start numeric(9,1), odometer_end numeric(9,1)
);
-- RLS, grants and policy "invoicing app only" on all three as in the migration; private storage bucket `receipts`.

-- ── Clients, client rates and phone calls (migration 20261229_clients_and_client_rates.sql) ──
-- Added 2026-12-29. Client names, emails and prices live only in these tables, never in the code.
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  alt_emails text[] not null default '{}',
  name text not null,
  company text,
  phone_tally_threshold_minutes integer,
  month_end_invoicing boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clients_email_key unique (email)
);

create table if not exists public.client_rates (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  service_key text not null,
  standard_rate numeric(10,2) not null,
  client_rate numeric(10,2) not null,
  allowance_quantity numeric,
  package_started_on date,
  ends_on date,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_rates_key unique (client_id, service_key)
);

create table if not exists public.phone_calls (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  call_date date not null,
  minutes integer not null check (minutes > 0),
  first_rate numeric(10,2) not null,
  second_rate numeric(10,2),          -- the second block on its own; null on calls logged before 2026-12-30
  next_rate numeric(10,2) not null,
  amount numeric(10,2) not null,
  invoice_id uuid references public.invoices(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists phone_calls_unbilled_idx
  on public.phone_calls (client_id, call_date) where invoice_id is null;

alter table public.client_rates add column if not exists ends_on date;
alter table public.clients add column if not exists month_end_invoicing boolean not null default false;

alter table public.invoices
  add column if not exists client_id uuid references public.clients(id) on delete set null;

alter table public.clients enable row level security;
alter table public.client_rates enable row level security;
alter table public.phone_calls enable row level security;

grant select, insert, update, delete on table public.clients to authenticated;
grant select, insert, update, delete on table public.client_rates to authenticated;
grant select, insert, update, delete on table public.phone_calls to authenticated;
grant all on table public.clients to service_role;
grant all on table public.client_rates to service_role;
grant all on table public.phone_calls to service_role;
revoke all on table public.clients from anon;
revoke all on table public.client_rates from anon;
revoke all on table public.phone_calls from anon;

drop policy if exists "Authenticated users only" on public.clients;
drop policy if exists "invoicing app only" on public.clients;
create policy "invoicing app only" on public.clients
  as permissive for all to authenticated
  using (public.has_app_access('invoicing'))
  with check (public.has_app_access('invoicing'));

drop policy if exists "Authenticated users only" on public.client_rates;
drop policy if exists "invoicing app only" on public.client_rates;
create policy "invoicing app only" on public.client_rates
  as permissive for all to authenticated
  using (public.has_app_access('invoicing'))
  with check (public.has_app_access('invoicing'));

drop policy if exists "Authenticated users only" on public.phone_calls;
drop policy if exists "invoicing app only" on public.phone_calls;
create policy "invoicing app only" on public.phone_calls
  as permissive for all to authenticated
  using (public.has_app_access('invoicing'))
  with check (public.has_app_access('invoicing'));
