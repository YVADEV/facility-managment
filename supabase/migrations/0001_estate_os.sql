-- Estate OS schema, row level security, and transactional helpers.
-- Apply in the Supabase SQL editor or with the Supabase CLI.
-- Enable pg_cron in the dashboard if you want the daily notification job.

create extension if not exists pgcrypto;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  first_name text not null default '',
  last_name text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'viewer')),
  property_ids uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  reporting_currency text not null default 'RON' check (reporting_currency in ('RON', 'EUR')),
  locale text not null default 'ro' check (locale in ('ro', 'en')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  timezone text not null default 'Europe/Bucharest',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, organization_id)
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null,
  name text not null,
  address_line text not null,
  city text not null,
  postal_code text not null default '',
  country text not null default 'România',
  area_sqm numeric not null default 0,
  rooms integer not null default 0,
  floor integer,
  occupancy_status text not null default 'vacant' check (occupancy_status in ('rented', 'vacant', 'renovation', 'personal', 'unavailable')),
  monthly_rent_minor integer not null default 0,
  rent_currency text not null default 'RON' check (rent_currency in ('RON', 'EUR')),
  estimated_value_minor integer,
  value_currency text check (value_currency in ('RON', 'EUR')),
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.property_images (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  source text not null check (source in ('inline', 'idb', 'storage')),
  href text not null,
  caption text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  full_name text not null,
  phone text not null default '',
  email text not null default '',
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.leases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  monthly_rent_minor integer not null,
  currency text not null check (currency in ('RON', 'EUR')),
  deposit_minor integer not null default 0,
  payment_due_day integer not null check (payment_due_day between 1 and 31),
  status text not null check (status in ('draft', 'active', 'ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null,
  name_ro text not null,
  name_en text not null,
  color text not null,
  icon text not null,
  classification text not null check (classification in ('operating', 'tax', 'capex', 'deposit', 'financing')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, key)
);

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  category_id uuid references public.expense_categories (id),
  target text not null check (target in ('expense', 'income')),
  income_type text check (income_type in ('rent', 'reimbursement', 'other', 'deposit')),
  title text not null,
  estimated_amount_minor integer not null,
  currency text not null check (currency in ('RON', 'EUR')),
  frequency text not null,
  interval integer not null default 1 check (interval > 0),
  interval_unit text not null,
  start_date date not null,
  end_date date,
  day_of_month integer,
  responsibility text not null,
  owner_share_bps integer not null default 10000,
  classification text not null,
  provider text not null default '',
  active boolean not null default true,
  skipped_dates date[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  category_id uuid not null references public.expense_categories (id),
  recurring_rule_id uuid references public.recurring_rules (id),
  occurrence_date date,
  detached boolean not null default false,
  title text not null,
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null check (currency in ('RON', 'EUR')),
  invoice_date date,
  due_date date not null,
  provider text not null default '',
  invoice_number text not null default '',
  description text not null default '',
  notes text not null default '',
  responsibility text not null check (responsibility in ('owner', 'tenant', 'reimbursable', 'split')),
  owner_share_bps integer not null default 10000,
  classification text not null,
  status_override text check (status_override in ('cancelled', 'estimated')),
  maintenance_ticket_id uuid,
  attachment_document_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index expenses_occurrence_uidx
  on public.expenses (recurring_rule_id, occurrence_date)
  where archived_at is null and recurring_rule_id is not null and occurrence_date is not null;

create table public.expense_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  expense_id uuid not null references public.expenses (id) on delete cascade,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency in ('RON', 'EUR')),
  paid_at date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.incomes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  lease_id uuid references public.leases (id),
  type text not null check (type in ('rent', 'reimbursement', 'other', 'deposit')),
  recurring_rule_id uuid references public.recurring_rules (id),
  occurrence_date date,
  title text not null,
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null check (currency in ('RON', 'EUR')),
  due_date date not null,
  status_override text check (status_override in ('cancelled', 'estimated')),
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index incomes_occurrence_uidx
  on public.incomes (recurring_rule_id, occurrence_date)
  where archived_at is null and recurring_rule_id is not null and occurrence_date is not null;

create table public.income_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  income_id uuid not null references public.incomes (id) on delete cascade,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency in ('RON', 'EUR')),
  paid_at date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.utility_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  type text not null,
  provider text not null default '',
  customer_number text not null default '',
  contract_number text not null default '',
  billing_frequency text not null,
  estimated_monthly_minor integer not null default 0,
  currency text not null check (currency in ('RON', 'EUR')),
  next_due_date date not null,
  payment_responsibility text not null,
  owner_share_bps integer not null default 10000,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.meter_readings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  utility_account_id uuid not null references public.utility_accounts (id) on delete cascade,
  reading_date date not null,
  value numeric not null,
  unit text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.contractors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  specialty text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.maintenance_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  title text not null,
  category text not null default '',
  description text not null default '',
  priority text not null check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null check (status in ('new', 'scheduled', 'in_progress', 'completed', 'cancelled')),
  contractor_id uuid references public.contractors (id),
  scheduled_date date,
  estimated_cost_minor integer,
  final_cost_minor integer,
  currency text not null check (currency in ('RON', 'EUR')),
  linked_expense_id uuid references public.expenses (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.expenses
  add constraint expenses_ticket_fk
  foreign key (maintenance_ticket_id) references public.maintenance_tickets (id);

create table public.maintenance_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  ticket_id uuid not null references public.maintenance_tickets (id) on delete cascade,
  kind text not null check (kind in ('before', 'after', 'invoice')),
  source text not null,
  href text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  category text not null,
  serial_number text not null default '',
  purchase_date date,
  purchase_price_minor integer,
  currency text check (currency in ('RON', 'EUR')),
  warranty_expires date,
  condition text not null,
  notes text not null default '',
  photo_source text,
  photo_href text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  category text not null,
  mime_type text not null default '',
  size integer not null default 0,
  source text not null,
  href text not null,
  property_id uuid references public.properties (id),
  tenant_id uuid references public.tenants (id),
  lease_id uuid references public.leases (id),
  expense_id uuid references public.expenses (id),
  maintenance_ticket_id uuid references public.maintenance_tickets (id),
  inventory_item_id uuid references public.inventory_items (id),
  expires_at date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.expenses
  add constraint expenses_document_fk
  foreign key (attachment_document_id) references public.documents (id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  href text not null default '',
  entity_id uuid,
  dedupe_key text not null,
  meta jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  enabled boolean not null default true,
  days_before integer[] not null default '{7,3,1,0}',
  email_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, organization_id, type)
);

create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  base text not null default 'EUR' check (base = 'EUR'),
  quote text not null default 'RON' check (quote = 'RON'),
  rate_e6 integer not null check (rate_e6 > 0),
  as_of date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, as_of)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  summary text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index properties_org_idx on public.properties (organization_id);
create index expenses_property_due_idx on public.expenses (property_id, due_date);
create index incomes_property_due_idx on public.incomes (property_id, due_date);
create index tickets_property_idx on public.maintenance_tickets (property_id, scheduled_date);
create index documents_property_idx on public.documents (property_id, category);
create index notifications_user_idx on public.notifications (user_id, read_at);

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles','organizations','organization_members','user_settings','properties','property_images',
    'tenants','leases','expense_categories','recurring_rules','expenses','expense_payments','incomes',
    'income_payments','utility_accounts','meter_readings','contractors','maintenance_tickets',
    'maintenance_attachments','inventory_items','documents','notifications','notification_preferences',
    'exchange_rates','audit_logs'
  ]
  loop
    execute format('drop trigger if exists touch_%I on public.%I', tbl, tbl);
    execute format('create trigger touch_%I before update on public.%I for each row execute function public.touch_updated_at()', tbl, tbl);
  end loop;
end $$;

create or replace function public.member_org()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.organization_members where user_id = auth.uid() limit 1
$$;

create or replace function public.member_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.organization_members where user_id = auth.uid() limit 1
$$;

create or replace function public.can_read_property(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.properties p
    join public.organization_members m on m.organization_id = p.organization_id
    where p.id = target
      and m.user_id = auth.uid()
      and (
        m.role = 'owner'
        or (m.role in ('manager', 'viewer') and p.id = any(m.property_ids))
      )
  )
$$;

create or replace function public.can_write_property(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.properties p
    join public.organization_members m on m.organization_id = p.organization_id
    where p.id = target
      and m.user_id = auth.uid()
      and (
        m.role = 'owner'
        or (m.role = 'manager' and p.id = any(m.property_ids))
      )
  )
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
  invite_org uuid;
  invite_role text;
  invite_properties uuid[];
  category record;
  pref text;
begin
  insert into public.profiles (id, email, first_name, last_name, phone)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    ''
  );

  invite_org := nullif(new.raw_user_meta_data->>'invite_organization_id', '')::uuid;
  if invite_org is not null then
    invite_role := coalesce(new.raw_user_meta_data->>'invite_role', 'viewer');
    if invite_role not in ('manager', 'viewer') then
      invite_role := 'viewer';
    end if;
    select coalesce(array_agg(value::uuid), '{}')
      into invite_properties
    from jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'invite_property_ids', '[]'::jsonb)) as value;
    insert into public.organization_members (organization_id, user_id, role, property_ids)
    values (invite_org, new.id, invite_role, invite_properties);
    insert into public.user_settings (user_id, organization_id)
    values (new.id, invite_org);
    foreach pref in array array['upcoming_bill','overdue_bill','unpaid_rent','expiring_lease','expiring_insurance','scheduled_maintenance','warranty_expiration']
    loop
      insert into public.notification_preferences (organization_id, user_id, type)
      values (invite_org, new.id, pref);
    end loop;
    return new;
  end if;

  org_id := gen_random_uuid();
  insert into public.organizations (id, name)
  values (org_id, coalesce(nullif(new.raw_user_meta_data->>'organization_name', ''), 'Organizație'));
  insert into public.organization_members (organization_id, user_id, role, property_ids)
  values (org_id, new.id, 'owner', null);
  insert into public.user_settings (user_id, organization_id)
  values (new.id, org_id);

  for category in
    select * from (values
      ('gas', 'Gaz', 'Gas', '#F97316', 'flame', 'operating'),
      ('electricity', 'Electricitate', 'Electricity', '#EAB308', 'zap', 'operating'),
      ('water', 'Apă', 'Water', '#0EA5E9', 'droplets', 'operating'),
      ('internet', 'Internet', 'Internet', '#8B5CF6', 'wifi', 'operating'),
      ('maintenance_fee', 'Întreținere', 'Maintenance fee', '#14B8A6', 'building', 'operating'),
      ('waste', 'Salubritate', 'Waste', '#78716C', 'trash', 'operating'),
      ('repairs', 'Reparații', 'Repairs', '#64748B', 'hammer', 'operating'),
      ('insurance', 'Asigurări', 'Insurance', '#6366F1', 'shield', 'operating'),
      ('taxes', 'Impozite', 'Taxes', '#EC4899', 'landmark', 'tax'),
      ('rent', 'Chirie', 'Rent', '#16A34A', 'banknote', 'operating'),
      ('financing', 'Finanțare', 'Financing', '#0F766E', 'landmark', 'financing'),
      ('capex', 'Investiții', 'Capital expenditure', '#B45309', 'hammer', 'capex'),
      ('other', 'Altele', 'Other', '#98A2B3', 'file', 'operating')
    ) as seed(key, name_ro, name_en, color, icon, classification)
  loop
    insert into public.expense_categories (organization_id, key, name_ro, name_en, color, icon, classification)
    values (org_id, category.key, category.name_ro, category.name_en, category.color, category.icon, category.classification);
  end loop;

  foreach pref in array array['upcoming_bill','overdue_bill','unpaid_rent','expiring_lease','expiring_insurance','scheduled_maintenance','warranty_expiration']
  loop
    insert into public.notification_preferences (organization_id, user_id, type)
    values (org_id, new.id, pref);
  end loop;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.complete_maintenance(
  p_ticket_id uuid,
  p_final_cost_minor integer,
  p_create_expense boolean,
  p_capex boolean,
  p_paid_at date
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  ticket public.maintenance_tickets;
  category_id uuid;
  category_class text;
  expense_id uuid;
begin
  select * into ticket from public.maintenance_tickets where id = p_ticket_id;
  if ticket.id is null then
    raise exception 'Intervenția nu există';
  end if;
  if ticket.linked_expense_id is not null and p_create_expense then
    raise exception 'Există deja o cheltuială pentru această intervenție' using errcode = '23505';
  end if;
  if p_create_expense then
    if p_final_cost_minor <= 0 then
      raise exception 'Costul final trebuie să fie mai mare decât zero';
    end if;
    select id, classification into category_id, category_class
    from public.expense_categories
    where organization_id = ticket.organization_id
      and key = case when p_capex then 'capex' else 'repairs' end;
    if category_id is null then
      raise exception 'Categoria de cheltuială lipsește';
    end if;
    expense_id := gen_random_uuid();
    insert into public.expenses (
      id, organization_id, property_id, category_id, title, amount_minor, currency,
      invoice_date, due_date, responsibility, owner_share_bps, classification,
      maintenance_ticket_id, description
    ) values (
      expense_id, ticket.organization_id, ticket.property_id, category_id, ticket.title,
      p_final_cost_minor, ticket.currency, p_paid_at, p_paid_at, 'owner', 10000,
      category_class, ticket.id, ticket.description
    );
    insert into public.expense_payments (
      organization_id, expense_id, amount_minor, currency, paid_at, note
    ) values (
      ticket.organization_id, expense_id, p_final_cost_minor, ticket.currency, p_paid_at, 'Cost final intervenție'
    );
    ticket.linked_expense_id := expense_id;
  end if;
  update public.maintenance_tickets
    set status = 'completed',
        final_cost_minor = p_final_cost_minor,
        linked_expense_id = ticket.linked_expense_id,
        updated_at = now()
    where id = ticket.id
    returning * into ticket;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, summary)
  values (ticket.organization_id, auth.uid(), 'complete', 'maintenance', ticket.id::text, ticket.title);
  return to_jsonb(ticket);
end;
$$;

create or replace function public.generate_notifications()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted integer := 0;
  today date := (now() at time zone 'Europe/Bucharest')::date;
begin
  insert into public.notifications (organization_id, user_id, type, title, body, href, entity_id, dedupe_key, meta)
  select e.organization_id, pref.user_id, 'overdue_bill', 'Factură restantă', e.title, '/app/calendar?event=expense:' || e.id::text, e.id,
         'overdue_bill:' || e.id::text, jsonb_build_object('date', e.due_date, 'title', e.title)
  from public.expenses e
  join public.notification_preferences pref
    on pref.organization_id = e.organization_id and pref.type = 'overdue_bill' and pref.enabled
  where e.archived_at is null
    and e.status_override is distinct from 'cancelled'
    and e.due_date < today
    and e.amount_minor > coalesce((select sum(p.amount_minor) from public.expense_payments p where p.expense_id = e.id), 0)
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics inserted = row_count;

  insert into public.notifications (organization_id, user_id, type, title, body, href, entity_id, dedupe_key, meta)
  select e.organization_id, pref.user_id, 'upcoming_bill', 'Factură apropiată', e.title, '/app/calendar?event=expense:' || e.id::text, e.id,
         'upcoming_bill:' || e.id::text || ':' || e.due_date::text, jsonb_build_object('date', e.due_date, 'title', e.title)
  from public.expenses e
  join public.notification_preferences pref
    on pref.organization_id = e.organization_id and pref.type = 'upcoming_bill' and pref.enabled
  where e.archived_at is null
    and e.due_date >= today
    and (e.due_date - today) = any(pref.days_before)
    and e.amount_minor > coalesce((select sum(p.amount_minor) from public.expense_payments p where p.expense_id = e.id), 0)
  on conflict (user_id, dedupe_key) do nothing;

  insert into public.notifications (organization_id, user_id, type, title, body, href, entity_id, dedupe_key, meta)
  select i.organization_id, pref.user_id, 'unpaid_rent', 'Chirie neîncasată', i.title, '/app/finances?tab=income', i.id,
         'unpaid_rent:' || i.id::text, jsonb_build_object('date', i.due_date, 'title', i.title)
  from public.incomes i
  join public.notification_preferences pref
    on pref.organization_id = i.organization_id and pref.type = 'unpaid_rent' and pref.enabled
  where i.archived_at is null
    and i.type = 'rent'
    and i.due_date <= today
    and i.amount_minor > coalesce((select sum(p.amount_minor) from public.income_payments p where p.income_id = i.id), 0)
  on conflict (user_id, dedupe_key) do nothing;

  return inserted;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('estate-os-notifications', '15 5 * * *', 'select public.generate_notifications()');
  end if;
exception
  when undefined_table or insufficient_privilege then
    null;
end $$;

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.user_settings enable row level security;
alter table public.properties enable row level security;
alter table public.property_images enable row level security;
alter table public.tenants enable row level security;
alter table public.leases enable row level security;
alter table public.expense_categories enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_payments enable row level security;
alter table public.incomes enable row level security;
alter table public.income_payments enable row level security;
alter table public.utility_accounts enable row level security;
alter table public.meter_readings enable row level security;
alter table public.contractors enable row level security;
alter table public.maintenance_tickets enable row level security;
alter table public.maintenance_attachments enable row level security;
alter table public.inventory_items enable row level security;
alter table public.documents enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or id in (select user_id from public.organization_members where organization_id = public.member_org()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy organizations_select on public.organizations for select to authenticated
  using (id = public.member_org());
create policy organizations_update on public.organizations for update to authenticated
  using (id = public.member_org() and public.member_role() = 'owner')
  with check (id = public.member_org() and public.member_role() = 'owner');

create policy members_select on public.organization_members for select to authenticated
  using (organization_id = public.member_org() and (user_id = auth.uid() or public.member_role() = 'owner'));
create policy members_update on public.organization_members for update to authenticated
  using (organization_id = public.member_org() and public.member_role() = 'owner')
  with check (organization_id = public.member_org() and role in ('manager', 'viewer', 'owner'));
create policy members_delete on public.organization_members for delete to authenticated
  using (organization_id = public.member_org() and public.member_role() = 'owner' and user_id <> auth.uid());

create policy settings_all on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy properties_select on public.properties for select to authenticated
  using (organization_id = public.member_org() and public.can_read_property(id));
create policy properties_write on public.properties for all to authenticated
  using (organization_id = public.member_org() and public.member_role() = 'owner')
  with check (organization_id = public.member_org() and public.member_role() = 'owner');

create policy images_select on public.property_images for select to authenticated
  using (public.can_read_property(property_id));
create policy images_write on public.property_images for all to authenticated
  using (public.member_role() = 'owner' and public.can_read_property(property_id))
  with check (organization_id = public.member_org() and public.member_role() = 'owner');

create policy property_read on public.tenants for select to authenticated using (public.can_read_property(property_id));
create policy property_write on public.tenants for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy leases_read on public.leases for select to authenticated using (public.can_read_property(property_id));
create policy leases_write on public.leases for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy categories_read on public.expense_categories for select to authenticated
  using (organization_id = public.member_org());
create policy categories_write on public.expense_categories for update to authenticated
  using (organization_id = public.member_org() and public.member_role() = 'owner')
  with check (organization_id = public.member_org());

create policy rules_read on public.recurring_rules for select to authenticated using (public.can_read_property(property_id));
create policy rules_write on public.recurring_rules for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy expenses_read on public.expenses for select to authenticated using (public.can_read_property(property_id));
create policy expenses_write on public.expenses for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy expense_pay_read on public.expense_payments for select to authenticated
  using (expense_id in (select id from public.expenses where public.can_read_property(property_id)));
create policy expense_pay_write on public.expense_payments for insert to authenticated
  with check (organization_id = public.member_org() and expense_id in (select id from public.expenses where public.can_write_property(property_id)));

create policy incomes_read on public.incomes for select to authenticated using (public.can_read_property(property_id));
create policy incomes_write on public.incomes for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy income_pay_read on public.income_payments for select to authenticated
  using (income_id in (select id from public.incomes where public.can_read_property(property_id)));
create policy income_pay_write on public.income_payments for insert to authenticated
  with check (organization_id = public.member_org() and income_id in (select id from public.incomes where public.can_write_property(property_id)));

create policy utilities_read on public.utility_accounts for select to authenticated using (public.can_read_property(property_id));
create policy utilities_write on public.utility_accounts for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy meters_read on public.meter_readings for select to authenticated
  using (utility_account_id in (select id from public.utility_accounts where public.can_read_property(property_id)));
create policy meters_write on public.meter_readings for insert to authenticated
  with check (organization_id = public.member_org() and utility_account_id in (select id from public.utility_accounts where public.can_write_property(property_id)));

create policy contractors_read on public.contractors for select to authenticated using (organization_id = public.member_org());
create policy contractors_write on public.contractors for all to authenticated
  using (organization_id = public.member_org() and public.member_role() in ('owner', 'manager'))
  with check (organization_id = public.member_org() and public.member_role() in ('owner', 'manager'));

create policy tickets_read on public.maintenance_tickets for select to authenticated using (public.can_read_property(property_id));
create policy tickets_write on public.maintenance_tickets for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy attachments_read on public.maintenance_attachments for select to authenticated
  using (ticket_id in (select id from public.maintenance_tickets where public.can_read_property(property_id)));
create policy attachments_write on public.maintenance_attachments for insert to authenticated
  with check (organization_id = public.member_org() and ticket_id in (select id from public.maintenance_tickets where public.can_write_property(property_id)));

create policy inventory_read on public.inventory_items for select to authenticated using (public.can_read_property(property_id));
create policy inventory_write on public.inventory_items for all to authenticated
  using (public.can_write_property(property_id))
  with check (organization_id = public.member_org() and public.can_write_property(property_id));

create policy documents_read on public.documents for select to authenticated
  using (
    organization_id = public.member_org()
    and (property_id is null or public.can_read_property(property_id))
    and (property_id is not null or public.member_role() in ('owner', 'manager'))
  );
create policy documents_write on public.documents for all to authenticated
  using (
    organization_id = public.member_org()
    and public.member_role() in ('owner', 'manager')
    and (property_id is null or public.can_write_property(property_id))
  )
  with check (
    organization_id = public.member_org()
    and public.member_role() in ('owner', 'manager')
    and (property_id is null or public.can_write_property(property_id))
  );

create policy notifications_own on public.notifications for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and organization_id = public.member_org());

create policy prefs_own on public.notification_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy rates_read on public.exchange_rates for select to authenticated using (organization_id = public.member_org());
create policy rates_write on public.exchange_rates for insert to authenticated
  with check (organization_id = public.member_org() and public.member_role() = 'owner');

create policy audit_read on public.audit_logs for select to authenticated
  using (organization_id = public.member_org() and public.member_role() in ('owner', 'manager'));
create policy audit_write on public.audit_logs for insert to authenticated
  with check (organization_id = public.member_org() and actor_id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.complete_maintenance(uuid, integer, boolean, boolean, date) to authenticated;
revoke all on function public.generate_notifications() from public, anon, authenticated;

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false), ('property-images', 'property-images', false)
on conflict (id) do update set public = false;

create policy documents_storage_read on storage.objects for select to authenticated
  using (
    bucket_id in ('documents', 'property-images')
    and (storage.foldername(name))[1] = public.member_org()::text
  );
create policy documents_storage_write on storage.objects for insert to authenticated
  with check (
    bucket_id in ('documents', 'property-images')
    and (storage.foldername(name))[1] = public.member_org()::text
    and public.member_role() in ('owner', 'manager')
  );
create policy documents_storage_delete on storage.objects for delete to authenticated
  using (
    bucket_id in ('documents', 'property-images')
    and (storage.foldername(name))[1] = public.member_org()::text
    and public.member_role() in ('owner', 'manager')
  );
