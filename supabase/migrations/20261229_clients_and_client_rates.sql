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
