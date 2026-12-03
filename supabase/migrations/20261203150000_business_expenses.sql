-- Business expenses, mileage log, yearly kilometres, and a private receipts bucket.
-- Run by hand in the Supabase SQL editor BEFORE deploying the app. Safe to re-run.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  vendor text not null,
  description text,
  category text not null check (category in ('advertising','meals','insurance','bank','licences','office','supplies','professional','admin','rent','repairs','travel','utilities','delivery','vehicle','home','other','capital')),
  brand text check (brand in ('seniors', 'business')),
  amount_before_tax numeric(12,2) not null default 0 check (amount_before_tax >= 0),
  gst numeric(12,2) not null default 0 check (gst >= 0),
  qst numeric(12,2) not null default 0 check (qst >= 0),
  tax_recoverable boolean not null default false,
  business_use_pct numeric(5,2) not null default 100 check (business_use_pct > 0 and business_use_pct <= 100),
  payment_method text,
  receipt_path text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists expenses_spent_on_idx on public.expenses (spent_on);

create table if not exists public.mileage_trips (
  id uuid primary key default gen_random_uuid(),
  trip_on date not null,
  from_place text, to_place text,
  purpose text not null,
  km numeric(8,1) not null check (km > 0),
  created_at timestamptz not null default now()
);
create index if not exists mileage_trips_trip_on_idx on public.mileage_trips (trip_on);

create table if not exists public.vehicle_years (
  year int primary key check (year between 2000 and 2100),
  total_km numeric(9,1) not null check (total_km >= 0),
  odometer_start numeric(9,1), odometer_end numeric(9,1)
);

do $$
declare t text;
begin
  foreach t in array array['expenses','mileage_trips','vehicle_years'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('drop policy if exists "invoicing app only" on public.%I', t);
    execute format('create policy "invoicing app only" on public.%I for all to authenticated using (public.has_app_access(''invoicing'')) with check (public.has_app_access(''invoicing''))', t);
  end loop;
end $$;

-- Private bucket for receipt photos (never public; the app reads them with short-lived signed links).
insert into storage.buckets (id, name, public, file_size_limit)
values ('receipts', 'receipts', false, 5242880)
on conflict (id) do update set public = false, file_size_limit = 5242880;

drop policy if exists "receipts invoicing app only" on storage.objects;
create policy "receipts invoicing app only" on storage.objects
  for all to authenticated
  using (bucket_id = 'receipts' and public.has_app_access('invoicing'))
  with check (bucket_id = 'receipts' and public.has_app_access('invoicing'));

notify pgrst, 'reload schema';
