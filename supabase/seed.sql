-- Local-development business only (`supabase db reset`). Never applied by `supabase db push --remote`.
insert into public.businesses (id, name, slug, description, email, phone, timezone, address)
values ('00000000-0000-4000-8000-000000000001', 'Harbour Home Services', 'harbour-home-services',
  'Plumbing, electrical and handyman work for homes across the Northern Beaches.',
  'office@harbour-home.test', '+61 2 5550 0100', 'Australia/Sydney', '12 Pittwater Road, Manly NSW 2095');
insert into public.services (business_id, name, description, price_from, price_to, estimated_duration) values
  ('00000000-0000-4000-8000-000000000001', 'Blocked drain clearing', 'Clear blocked kitchen, bathroom and outdoor drains.', 180, 420, 90),
  ('00000000-0000-4000-8000-000000000001', 'Hot water repair', 'Diagnose and repair gas or electric hot water systems.', 150, null, 120),
  ('00000000-0000-4000-8000-000000000001', 'Power point installation', 'Install or replace power points, licensed electrician.', 120, 250, 60),
  ('00000000-0000-4000-8000-000000000001', 'Bathroom renovation consult', 'On-site measure and quote for bathroom renovations.', null, null, 60);
