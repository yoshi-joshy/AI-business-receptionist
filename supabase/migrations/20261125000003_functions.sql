-- Business logic that must be atomic. Errors are raised with a stable machine code
-- as the message; the app maps codes to safe user-facing text.

-- Onboarding ------------------------------------------------------------------
create function public.create_business(p_name text, p_slug text, p_timezone text, p_full_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_email text; v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select email into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 1));
  if exists (select 1 from public.profiles where id = v_uid) then raise exception 'profile_exists'; end if;
  insert into public.businesses(name, slug, timezone, email)
    values (btrim(p_name), p_slug, p_timezone, v_email) returning id into v_id;
  insert into public.profiles(id, business_id, full_name, email, role)
    values (v_uid, v_id, btrim(p_full_name), v_email, 'owner');
  return v_id;
end $$;

-- Availability ----------------------------------------------------------------
-- Single source of truth for whether a slot is bookable; null means yes.
create function private.slot_problem(b public.businesses, p_start timestamptz, p_end timestamptz, p_now timestamptz default now())
returns text language plpgsql stable set search_path = '' as $$
declare
  ls timestamp := p_start at time zone b.timezone;
  le timestamp := p_end at time zone b.timezone;
  day_key text := (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from ls)::int + 1];
begin
  if p_end <= p_start then return 'invalid_range'; end if;
  if p_start < p_now + make_interval(mins => b.min_notice_minutes) then return 'too_soon'; end if;
  if ls::date > (p_now at time zone b.timezone)::date + b.max_advance_days then return 'too_far_ahead'; end if;
  if ls::date = any (b.closed_dates) then return 'closed'; end if;
  if le::date <> ls::date then return 'outside_hours'; end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(b.business_hours -> day_key, '[]'::jsonb)) i
    where ls::time >= (i->>'open')::time and le::time <= (i->>'close')::time
  ) then return 'outside_hours'; end if;
  if exists (
    select 1 from public.appointments a
    where a.business_id = b.id and a.status in ('requested','confirmed')
      and tstzrange(a.scheduled_start, a.scheduled_end, '[)') &&
          tstzrange(p_start - make_interval(mins => b.buffer_minutes), p_end + make_interval(mins => b.buffer_minutes), '[)')
  ) then return 'slot_taken'; end if;
  return null;
end $$;

create function public.get_available_slots(p_business_id uuid, p_date date, p_duration_minutes int)
returns table (slot_start timestamptz, slot_end timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare b public.businesses; i jsonb; t timestamp; s timestamptz; e timestamptz; day_key text;
begin
  -- Signed-in callers may only ask about their own business.
  if (select auth.role()) = 'authenticated' and p_business_id is distinct from private.current_business_id() then
    raise exception 'forbidden';
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 15 and 720 then raise exception 'invalid_duration'; end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  day_key := (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from p_date)::int + 1];
  for i in select * from jsonb_array_elements(coalesce(b.business_hours -> day_key, '[]'::jsonb)) loop
    t := p_date + (i->>'open')::time;
    while t + make_interval(mins => p_duration_minutes) <= p_date + (i->>'close')::time loop
      s := t at time zone b.timezone;
      e := s + make_interval(mins => p_duration_minutes);
      -- Skip wall-clock times that do not exist (DST gap).
      if (s at time zone b.timezone) = t and private.slot_problem(b, s, e) is null then
        slot_start := s; slot_end := e; return next;
      end if;
      t := t + make_interval(mins => b.slot_interval_minutes);
    end loop;
  end loop;
end $$;

-- Leads -----------------------------------------------------------------------
create function public.create_lead(
  p_business_id uuid, p_idempotency_key text, p_customer_name text, p_email text, p_phone text,
  p_description text, p_service_id uuid default null, p_address text default null,
  p_qualification jsonb default '{}', p_source text default 'ai_chat', p_conversation_id uuid default null
) returns table (lead_id uuid, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
declare v_lead public.leads; v_dup boolean := true; v_email text := lower(btrim(p_email));
begin
  if p_service_id is not null and not exists (
    select 1 from public.services where id = p_service_id and business_id = p_business_id and active
  ) then raise exception 'service_not_found'; end if;
  if p_conversation_id is not null and not exists (
    select 1 from public.conversations where id = p_conversation_id and business_id = p_business_id
  ) then raise exception 'conversation_not_found'; end if;

  -- Serialise submissions from the same customer so concurrent retries cannot both insert.
  -- (Always taken in the same order: key, then customer.)
  perform pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || p_idempotency_key, 2));
  perform pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || v_email, 3));

  select * into v_lead from public.leads l
   where l.business_id = p_business_id and l.idempotency_key = p_idempotency_key;
  if not found then
    -- Same person, same service, within 24h, from any conversation. Requires matching email AND phone.
    select * into v_lead from public.leads l
     where l.business_id = p_business_id and lower(l.email) = v_email
       and regexp_replace(l.phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g')
       and l.service_id is not distinct from p_service_id
       and l.status not in ('converted','lost') and l.created_at > now() - interval '24 hours'
     order by l.created_at desc limit 1;
  end if;

  if v_lead.id is null then
    insert into public.leads(business_id, service_id, customer_name, email, phone, description, address,
                             qualification_data, source, idempotency_key)
    values (p_business_id, p_service_id, btrim(p_customer_name), v_email, btrim(p_phone), btrim(p_description),
            nullif(btrim(p_address), ''), coalesce(p_qualification, '{}'), p_source, p_idempotency_key)
    returning * into v_lead;
    v_dup := false;
  elsif (v_lead.description, v_lead.email, v_lead.phone, v_lead.customer_name, coalesce(v_lead.address, ''))
        is distinct from (btrim(p_description), v_email, btrim(p_phone), btrim(p_customer_name),
                          coalesce(nullif(btrim(p_address), ''), v_lead.address, '')) then
    -- Nothing the customer said is lost: differing details become a system note (exact repeats are not re-noted).
    insert into public.lead_notes(business_id, lead_id, content)
    select p_business_id, v_lead.id, n.content
    from (select left(format(E'Customer re-submitted this enquiry.\nName: %s\nEmail: %s\nPhone: %s\nAddress: %s\nDetails: %s',
            btrim(p_customer_name), v_email, btrim(p_phone), coalesce(nullif(btrim(p_address), ''), '-'),
            btrim(p_description)), 6000) as content) n
    where not exists (select 1 from public.lead_notes x where x.lead_id = v_lead.id and x.content = n.content);
  end if;

  if p_conversation_id is not null then
    insert into public.conversation_leads(conversation_id, lead_id, business_id)
      values (p_conversation_id, v_lead.id, p_business_id) on conflict do nothing;
    update public.conversations c set lead_id = coalesce(c.lead_id, v_lead.id) where c.id = p_conversation_id;
  end if;
  lead_id := v_lead.id; duplicate := v_dup; return next;
end $$;

-- Appointments ----------------------------------------------------------------
create function public.book_appointment(
  p_business_id uuid, p_lead_id uuid, p_service_id uuid, p_start timestamptz, p_end timestamptz,
  p_conversation_id uuid default null, p_notes text default ''
) returns table (appointment_id uuid, appointment_status text, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
declare b public.businesses; s public.services; a public.appointments; v_problem text;
begin
  if (select auth.role()) = 'authenticated' and p_business_id is distinct from private.current_business_id() then
    raise exception 'forbidden';
  end if;
  -- Row lock serialises all bookings for this business; the exclusion constraint is the backstop.
  select * into b from public.businesses where id = p_business_id for update;
  if not found then raise exception 'business_not_found'; end if;
  perform 1 from public.leads where id = p_lead_id and business_id = p_business_id;
  if not found then raise exception 'lead_not_found'; end if;
  -- From chat, the lead must belong to that conversation.
  if p_conversation_id is not null and not exists (
    select 1 from public.conversation_leads cl
    where cl.conversation_id = p_conversation_id and cl.lead_id = p_lead_id and cl.business_id = p_business_id
  ) then raise exception 'lead_not_found'; end if;
  select * into s from public.services where id = p_service_id and business_id = p_business_id and active;
  if not found then raise exception 'service_not_found'; end if;

  -- Idempotent: the same booking again returns the existing one.
  select * into a from public.appointments x where x.business_id = p_business_id and x.lead_id = p_lead_id
    and x.service_id = p_service_id and x.scheduled_start = p_start and x.status in ('requested','confirmed');
  if found then
    appointment_id := a.id; appointment_status := a.status; duplicate := true; return next; return;
  end if;

  if p_end <= p_start or p_end - p_start > interval '12 hours' then raise exception 'invalid_range'; end if;
  if p_end - p_start < make_interval(mins => s.estimated_duration) then raise exception 'duration_too_short'; end if;
  -- A chat visitor may hold one slot per lead, and may not inflate its length.
  if p_conversation_id is not null then
    if p_end - p_start > make_interval(mins => s.estimated_duration) then raise exception 'duration_too_long'; end if;
    if exists (select 1 from public.appointments x where x.lead_id = p_lead_id
      and x.status in ('requested','confirmed') and x.scheduled_start > now()) then raise exception 'lead_already_booked'; end if;
  end if;

  v_problem := private.slot_problem(b, p_start, p_end);
  if v_problem is not null then raise exception '%', v_problem; end if;

  begin
    insert into public.appointments(business_id, lead_id, service_id, scheduled_start, scheduled_end, status, notes)
    values (p_business_id, p_lead_id, p_service_id, p_start, p_end,
            case when b.booking_mode = 'instant' then 'confirmed' else 'requested' end, coalesce(p_notes, ''))
    returning * into a;
  exception when exclusion_violation then
    raise exception 'slot_taken';
  end;
  appointment_id := a.id; appointment_status := a.status; duplicate := false; return next;
end $$;

create function public.set_appointment_status(p_appointment_id uuid, p_status text)
returns text language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found or a.business_id is distinct from private.current_business_id() then
    raise exception 'appointment_not_found';
  end if;
  if a.status = p_status then return a.status; end if;
  if not ((a.status = 'requested' and p_status in ('confirmed','cancelled'))
       or (a.status = 'confirmed' and p_status in ('completed','cancelled'))) then
    raise exception 'invalid_transition';
  end if;
  update public.appointments set status = p_status where id = a.id;
  return p_status;
end $$;

-- Outbox: written in the same transaction as the change it describes ----------
create function private.emit_event(p_business uuid, p_type text, p_aggregate uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.outbox_events(business_id, event_type, aggregate_id, payload)
    values (p_business, p_type, p_aggregate, p_payload) on conflict do nothing returning id into v_id;
  if v_id is not null then
    insert into public.event_deliveries(event_id, channel) values (v_id, 'n8n'), (v_id, 'email');
  end if;
end $$;

create function private.on_lead_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.emit_event(new.business_id, 'lead.created', new.id, jsonb_build_object(
    'lead_id', new.id, 'service_id', new.service_id, 'customer_name', new.customer_name, 'email', new.email,
    'phone', new.phone, 'description', new.description, 'address', new.address, 'source', new.source,
    'service_name', (select name from public.services where id = new.service_id)));
  return new;
end $$;
create trigger lead_created after insert on public.leads for each row execute function private.on_lead_created();

create function private.on_appointment_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  if new.status in ('requested','confirmed','cancelled') then
    perform private.emit_event(new.business_id, 'appointment.' || new.status, new.id, (
      select jsonb_build_object('appointment_id', new.id, 'lead_id', new.lead_id, 'service_id', new.service_id,
        'customer_name', l.customer_name, 'email', l.email, 'phone', l.phone, 'service_name', s.name,
        'scheduled_start', new.scheduled_start, 'scheduled_end', new.scheduled_end)
      from public.leads l, public.services s where l.id = new.lead_id and s.id = new.service_id));
  end if;
  return new;
end $$;
create trigger appointment_changed after insert or update of status on public.appointments
  for each row execute function private.on_appointment_changed();

-- SKIP LOCKED + lease: concurrent workers never take the same delivery; a crashed worker's lease expires.
create function public.claim_event_deliveries(p_limit int default 20, p_lease_seconds int default 120, p_business_id uuid default null)
returns table (delivery_id uuid, event_id uuid, channel text, attempts int, event_type text,
               business_id uuid, payload jsonb, event_created_at timestamptz)
language sql security definer set search_path = '' as $$
  with due as (
    select d.id from public.event_deliveries d
    where ((d.status = 'pending' and d.next_attempt_at <= now())
       or (d.status = 'processing' and d.locked_until < now()))
      and (p_business_id is null or exists (
        select 1 from public.outbox_events o where o.id = d.event_id and o.business_id = p_business_id))
    order by d.next_attempt_at limit least(p_limit, 100) for update skip locked
  ), claimed as (
    update public.event_deliveries d
       set status = 'processing', attempts = d.attempts + 1, locked_until = now() + make_interval(secs => p_lease_seconds)
      from due where d.id = due.id returning d.*
  )
  select c.id, e.id, c.channel, c.attempts, e.event_type, e.business_id, e.payload, e.created_at
  from claimed c join public.outbox_events e on e.id = c.event_id
$$;

-- True: caller may send. False: already sent. Raises email_in_progress if another worker holds it.
create function public.claim_email(p_business_id uuid, p_event_id uuid, p_template text, p_recipient text, p_dedupe_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.email_deliveries;
begin
  insert into public.email_deliveries(business_id, event_id, template, recipient, dedupe_key, attempts, locked_until)
  values (p_business_id, p_event_id, p_template, p_recipient, p_dedupe_key, 1, now() + interval '2 minutes')
  on conflict (dedupe_key) do nothing;
  if found then return true; end if;
  select * into r from public.email_deliveries where dedupe_key = p_dedupe_key for update;
  if r.status = 'sent' then return false; end if;
  if r.status = 'sending' and r.locked_until > now() then raise exception 'email_in_progress'; end if;
  update public.email_deliveries
     set status = 'sending', attempts = r.attempts + 1, locked_until = now() + interval '2 minutes'
   where id = r.id;
  return true;
end $$;

-- Returns 'process' | 'duplicate' | 'in_progress'
create function public.claim_webhook(p_event_id text, p_event_type text)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.webhook_receipts;
begin
  insert into public.webhook_receipts(event_id, event_type, locked_until)
    values (p_event_id, p_event_type, now() + interval '1 minute') on conflict do nothing;
  if found then return 'process'; end if;
  select * into r from public.webhook_receipts where event_id = p_event_id for update;
  if r.status = 'completed' then return 'duplicate'; end if;
  if r.status = 'processing' and r.locked_until > now() then return 'in_progress'; end if;
  update public.webhook_receipts set status = 'processing', locked_until = now() + interval '1 minute'
   where event_id = p_event_id;
  return 'process';
end $$;

-- Chat ------------------------------------------------------------------------
create function public.lock_conversation(p_id uuid, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set locked_until = now() + make_interval(secs => p_seconds)
   where id = p_id and (locked_until is null or locked_until < now());
  return found;
end $$;

create function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.rate_limits as r (key, window_start, count) values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning r.count into v_count;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return v_count <= p_limit;
end $$;

-- Dashboard (security invoker: RLS scopes every count) ------------------------
create function public.dashboard_stats() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'total', count(*),
    'new', count(*) filter (where status = 'new'),
    'contacted', count(*) filter (where status = 'contacted'),
    'qualified', count(*) filter (where status = 'qualified'),
    'quoted', count(*) filter (where status = 'quoted'),
    'converted', count(*) filter (where status = 'converted'),
    'lost', count(*) filter (where status = 'lost'),
    'upcoming', (select count(*) from public.appointments a
                 where a.status in ('requested','confirmed') and a.scheduled_start > now()),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('date', d::date, 'count', (
        select count(*) from public.leads l
        where (l.created_at at time zone b.timezone)::date = d::date)) order by d), '[]')
      from public.businesses b,
        generate_series(((now() at time zone b.timezone)::date - 13)::timestamp,
                        (now() at time zone b.timezone)::date::timestamp, interval '1 day') d)
  ) from public.leads
$$;

-- Execution rights ------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.create_business(text,text,text,text), public.set_appointment_status(uuid,text),
  public.dashboard_stats() to authenticated;
grant execute on function public.get_available_slots(uuid,date,int) to authenticated, service_role;
grant execute on function public.book_appointment(uuid,uuid,uuid,timestamptz,timestamptz,uuid,text) to authenticated, service_role;
grant execute on function public.create_lead(uuid,text,text,text,text,text,uuid,text,jsonb,text,uuid),
  public.claim_event_deliveries(int,int,uuid), public.claim_email(uuid,uuid,text,text,text), public.claim_webhook(text,text),
  public.lock_conversation(uuid,int), public.check_rate_limit(text,int,int) to service_role;
revoke execute on all functions in schema private from public;
grant execute on function private.current_business_id(), private.is_owner(), private.is_valid_timezone(text),
  private.is_valid_business_hours(jsonb) to authenticated, service_role;
