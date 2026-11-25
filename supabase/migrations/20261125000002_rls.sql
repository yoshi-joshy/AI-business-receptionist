-- Row Level Security. anon gets nothing at all: visitors only reach the app's chat API.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

create function private.current_business_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select business_id from public.profiles where id = (select auth.uid())
$$;
create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'owner')
$$;

grant usage on schema private to authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['businesses','profiles','services','leads','lead_notes','conversations',
    'conversation_leads','messages','appointments','outbox_events','event_deliveries','email_deliveries',
    'webhook_receipts','rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
grant usage on all sequences in schema public to service_role;

-- businesses: members read, owner updates (never id/slug/timestamps).
grant select on public.businesses to authenticated;
grant update (name, description, email, phone, timezone, address, business_hours, booking_mode,
  slot_interval_minutes, buffer_minutes, min_notice_minutes, max_advance_days, closed_dates)
  on public.businesses to authenticated;
create policy businesses_select on public.businesses for select to authenticated
  using (id = (select private.current_business_id()));
create policy businesses_update on public.businesses for update to authenticated
  using (id = (select private.current_business_id()) and (select private.is_owner()))
  with check (id = (select private.current_business_id()));

-- profiles: members see colleagues; a user may only change their own name (not role/business).
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (business_id = (select private.current_business_id()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- services: members read, owner writes.
grant select, delete on public.services to authenticated;
grant insert (business_id, name, description, price_from, price_to, estimated_duration, active) on public.services to authenticated;
grant update (name, description, price_from, price_to, estimated_duration, active) on public.services to authenticated;
create policy services_select on public.services for select to authenticated
  using (business_id = (select private.current_business_id()));
create policy services_insert on public.services for insert to authenticated
  with check (business_id = (select private.current_business_id()) and (select private.is_owner()));
create policy services_update on public.services for update to authenticated
  using (business_id = (select private.current_business_id()) and (select private.is_owner()))
  with check (business_id = (select private.current_business_id()));
create policy services_delete on public.services for delete to authenticated
  using (business_id = (select private.current_business_id()) and (select private.is_owner()));

-- leads: members read and move status. Customer-supplied data is immutable from the dashboard.
grant select on public.leads to authenticated;
grant update (status) on public.leads to authenticated;
create policy leads_select on public.leads for select to authenticated
  using (business_id = (select private.current_business_id()));
create policy leads_update on public.leads for update to authenticated
  using (business_id = (select private.current_business_id()))
  with check (business_id = (select private.current_business_id()));

grant select on public.lead_notes to authenticated;
grant insert (business_id, lead_id, author_id, content) on public.lead_notes to authenticated;
create policy lead_notes_select on public.lead_notes for select to authenticated
  using (business_id = (select private.current_business_id()));
create policy lead_notes_insert on public.lead_notes for insert to authenticated
  with check (business_id = (select private.current_business_id()) and author_id = (select auth.uid()));

-- conversations/messages: read-only; session_id is a credential hash and is never exposed.
grant select (id, business_id, lead_id, status, created_at, updated_at) on public.conversations to authenticated;
create policy conversations_select on public.conversations for select to authenticated
  using (business_id = (select private.current_business_id()));
grant select on public.conversation_leads to authenticated;
create policy conversation_leads_select on public.conversation_leads for select to authenticated
  using (business_id = (select private.current_business_id()));
grant select on public.messages to authenticated;
create policy messages_select on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c
    where c.id = conversation_id and c.business_id = (select private.current_business_id())));

-- appointments: members read and edit notes. Status/time change only through RPCs.
grant select on public.appointments to authenticated;
grant update (notes) on public.appointments to authenticated;
create policy appointments_select on public.appointments for select to authenticated
  using (business_id = (select private.current_business_id()));
create policy appointments_update on public.appointments for update to authenticated
  using (business_id = (select private.current_business_id()))
  with check (business_id = (select private.current_business_id()));

-- Delivery health: owner read-only. webhook_receipts and rate_limits have no policies on purpose.
grant select on public.outbox_events, public.event_deliveries, public.email_deliveries to authenticated;
create policy outbox_select on public.outbox_events for select to authenticated
  using (business_id = (select private.current_business_id()) and (select private.is_owner()));
create policy deliveries_select on public.event_deliveries for select to authenticated
  using ((select private.is_owner()) and exists (select 1 from public.outbox_events e
    where e.id = event_id and e.business_id = (select private.current_business_id())));
create policy email_deliveries_select on public.email_deliveries for select to authenticated
  using (business_id = (select private.current_business_id()) and (select private.is_owner()));
