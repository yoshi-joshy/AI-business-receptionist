-- Core schema: tables, constraints, indexes.
create extension if not exists btree_gist with schema extensions;

-- Helper functions live in a schema that PostgREST does not expose.
create schema if not exists private;
revoke all on schema private from public;

-- Close the door first: nothing in public is reachable until explicitly granted.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function private.is_valid_timezone(tz text) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  if tz is null or tz !~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$' then return false; end if;
  perform now() at time zone tz;
  return true;
exception when others then
  return false;
end $$;

-- business_hours: {"mon":[{"open":"08:00","close":"17:00"}], ... ,"sun":[]}
-- Missing or empty day = closed. Times are local wall-clock, same-day intervals.
create function private.is_valid_business_hours(h jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d text; v jsonb; i jsonb;
begin
  if h is null or jsonb_typeof(h) <> 'object' then return false; end if;
  for d, v in select * from jsonb_each(h) loop
    if d not in ('mon','tue','wed','thu','fri','sat','sun') then return false; end if;
    if jsonb_typeof(v) <> 'array' then return false; end if;
    for i in select * from jsonb_array_elements(v) loop
      if jsonb_typeof(i) <> 'object' then return false; end if;
      if coalesce(i->>'open','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
      if coalesce(i->>'close','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
      if (i->>'open') >= (i->>'close') then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  description text not null default '' check (char_length(description) <= 2000),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or char_length(phone) <= 40),
  timezone text not null default 'UTC' check (private.is_valid_timezone(timezone)),
  address text check (address is null or char_length(address) <= 400),
  business_hours jsonb not null default
    '{"mon":[{"open":"08:00","close":"17:00"}],"tue":[{"open":"08:00","close":"17:00"}],"wed":[{"open":"08:00","close":"17:00"}],"thu":[{"open":"08:00","close":"17:00"}],"fri":[{"open":"08:00","close":"17:00"}],"sat":[],"sun":[]}'
    check (private.is_valid_business_hours(business_hours)),
  -- Availability rules
  booking_mode text not null default 'request' check (booking_mode in ('request','instant')),
  slot_interval_minutes int not null default 30 check (slot_interval_minutes between 5 and 240),
  buffer_minutes int not null default 0 check (buffer_minutes between 0 and 240),
  min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 43200),
  max_advance_days int not null default 60 check (max_advance_days between 1 and 365),
  closed_dates date[] not null default '{}' check (cardinality(closed_dates) <= 366),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text not null,
  role text not null default 'staff' check (role in ('owner','staff')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_business_idx on public.profiles(business_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  price_from numeric(10,2) check (price_from >= 0),
  price_to numeric(10,2) check (price_to >= 0),
  estimated_duration int not null default 60 check (estimated_duration between 15 and 720), -- minutes
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint services_price_range check (price_from is null or price_to is null or price_to >= price_from),
  unique (id, business_id)
);
create unique index services_name_unique on public.services(business_id, lower(btrim(name)));
create index services_active_idx on public.services(business_id) where active;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid,
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 120),
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text not null check (char_length(phone) between 5 and 40),
  description text not null check (char_length(btrim(description)) between 1 and 4000),
  address text check (address is null or char_length(address) <= 400),
  status text not null default 'new' check (status in ('new','contacted','qualified','quoted','converted','lost')),
  qualification_data jsonb not null default '{}'
    check (jsonb_typeof(qualification_data) = 'object' and pg_column_size(qualification_data) < 16384),
  source text not null default 'ai_chat' check (char_length(source) between 1 and 40),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, idempotency_key),
  unique (id, business_id),
  foreign key (service_id, business_id) references public.services(id, business_id) on delete set null (service_id)
);
create index leads_business_created_idx on public.leads(business_id, created_at desc);
create index leads_business_status_idx on public.leads(business_id, status);
create index leads_service_idx on public.leads(service_id);
create index leads_dedupe_idx on public.leads(business_id, lower(email), created_at desc);

create table public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid not null,
  author_id uuid references public.profiles(id) on delete set null, -- null = system note
  content text not null check (char_length(btrim(content)) between 1 and 6000),
  created_at timestamptz not null default now(),
  foreign key (lead_id, business_id) references public.leads(id, business_id) on delete cascade
);
create index lead_notes_lead_idx on public.lead_notes(lead_id, created_at);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid,
  session_id text not null check (session_id ~ '^[0-9a-f]{64}$'), -- SHA-256 of the visitor's secret token
  status text not null default 'active' check (status in ('active','closed')),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, session_id),
  unique (id, business_id),
  foreign key (lead_id, business_id) references public.leads(id, business_id) on delete set null (lead_id)
);
create index conversations_business_idx on public.conversations(business_id, updated_at desc);
create index conversations_lead_idx on public.conversations(lead_id);

-- A conversation may raise several enquiries. conversations.lead_id is the first;
-- this table is the complete set and is what authorises bookings from chat.
create table public.conversation_leads (
  conversation_id uuid not null,
  lead_id uuid not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (conversation_id, lead_id),
  foreign key (conversation_id, business_id) references public.conversations(id, business_id) on delete cascade,
  foreign key (lead_id, business_id) references public.leads(id, business_id) on delete cascade
);
create index conversation_leads_lead_idx on public.conversation_leads(lead_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant','tool')),
  content text not null default '' check (char_length(content) <= 20000),
  tool_name text,
  tool_use_id text,
  tool_input jsonb,
  tool_result jsonb,
  client_message_id uuid,
  created_at timestamptz not null default now(),
  constraint messages_tool_shape check (
    (role = 'tool') = (tool_name is not null and tool_use_id is not null and tool_result is not null))
);
create unique index messages_client_unique on public.messages(conversation_id, client_message_id)
  where client_message_id is not null;
create index messages_conversation_idx on public.messages(conversation_id, seq);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid not null,
  service_id uuid not null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  status text not null default 'requested' check (status in ('requested','confirmed','completed','cancelled')),
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_time_order check (
    scheduled_end > scheduled_start and scheduled_end - scheduled_start <= interval '24 hours'),
  foreign key (lead_id, business_id) references public.leads(id, business_id),
  foreign key (service_id, business_id) references public.services(id, business_id),
  -- Database-level double-booking protection. Requested slots are held too.
  constraint appointments_no_overlap exclude using gist (
    business_id extensions.gist_uuid_ops with =,
    tstzrange(scheduled_start, scheduled_end, '[)') with &&
  ) where (status in ('requested','confirmed'))
);
create index appointments_business_start_idx on public.appointments(business_id, scheduled_start);
create index appointments_lead_idx on public.appointments(lead_id);
create index appointments_service_idx on public.appointments(service_id);

-- Transactional outbox -------------------------------------------------------
create table public.outbox_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  event_type text not null check (event_type in
    ('lead.created','appointment.requested','appointment.confirmed','appointment.cancelled')),
  aggregate_id uuid not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (event_type, aggregate_id)
);
create index outbox_events_business_idx on public.outbox_events(business_id, created_at desc);

create table public.event_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.outbox_events(id) on delete cascade,
  channel text not null check (channel in ('n8n','email')),
  status text not null default 'pending' check (status in ('pending','processing','delivered','failed','skipped')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, channel)
);
create index event_deliveries_due_idx on public.event_deliveries(next_attempt_at) where status in ('pending','processing');

create table public.email_deliveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  event_id uuid references public.outbox_events(id) on delete set null,
  template text not null,
  recipient text not null,
  dedupe_key text not null unique,
  status text not null default 'sending' check (status in ('sending','sent','failed')),
  provider_id text,
  attempts int not null default 0,
  locked_until timestamptz,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index email_deliveries_business_idx on public.email_deliveries(business_id, created_at desc);

-- Inbound webhook de-duplication.
create table public.webhook_receipts (
  event_id text primary key check (char_length(event_id) between 8 and 200),
  source text not null default 'n8n',
  event_type text not null,
  status text not null default 'processing' check (status in ('processing','completed','failed')),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count int not null
);

do $$ declare t text; begin
  foreach t in array array['businesses','profiles','services','leads','conversations','appointments',
    'event_deliveries','email_deliveries','webhook_receipts'] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', t);
  end loop;
end $$;
