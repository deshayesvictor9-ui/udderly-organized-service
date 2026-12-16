create table if not exists public.parts_catalog (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null default public.current_concession_id() references public.concessions(id) on delete cascade,
  barcode text not null,
  part_ref text not null,
  part_name text not null default '',
  created_at timestamptz not null default now(),
  constraint parts_catalog_concession_barcode_key unique (concession_id, barcode),
  constraint parts_catalog_barcode_len check (char_length(barcode) between 1 and 200),
  constraint parts_catalog_part_ref_len check (char_length(part_ref) between 1 and 200),
  constraint parts_catalog_part_name_len check (char_length(part_name) <= 300)
);

create index if not exists parts_catalog_concession_ref_idx on public.parts_catalog (concession_id, part_ref);

grant select, delete on public.parts_catalog to authenticated;
grant insert (barcode, part_ref, part_name), update (barcode, part_ref, part_name) on public.parts_catalog to authenticated;
grant all on public.parts_catalog to service_role;

alter table public.parts_catalog enable row level security;

create policy "Members read catalog" on public.parts_catalog for select to authenticated
  using (concession_id = (select public.current_concession_id()));
create policy "Members add to catalog" on public.parts_catalog for insert to authenticated
  with check (concession_id = (select public.current_concession_id()));
create policy "Members update catalog" on public.parts_catalog for update to authenticated
  using (concession_id = (select public.current_concession_id()))
  with check (concession_id = (select public.current_concession_id()));
create policy "Members delete from catalog" on public.parts_catalog for delete to authenticated
  using (concession_id = (select public.current_concession_id()));

alter table public.concessions
  add column if not exists logo_url text,
  add column if not exists address text,
  add column if not exists phone text,
  add column if not exists secretary_email text,
  add column if not exists alert_min_count integer not null default 2,
  add column if not exists alert_days_window integer not null default 90;

alter table public.concessions
  add constraint concessions_alert_min_count_check check (alert_min_count between 2 and 50),
  add constraint concessions_alert_days_window_check check (alert_days_window between 1 and 3650),
  add constraint concessions_texts_len check (
    char_length(coalesce(logo_url, '')) <= 500 and char_length(coalesce(address, '')) <= 500
    and char_length(coalesce(phone, '')) <= 50 and char_length(coalesce(secretary_email, '')) <= 320
    and char_length(name) between 1 and 200
  );

grant select on public.concessions to authenticated;
grant update (name, logo_url, address, phone, secretary_email, alert_min_count, alert_days_window) on public.concessions to authenticated;

create policy "Admins update their concession" on public.concessions for update to authenticated
  using (id = (select public.current_concession_id()) and public.has_role((select auth.uid()), 'admin'))
  with check (id = (select public.current_concession_id()) and public.has_role((select auth.uid()), 'admin'));

create policy "Concession logos: members read" on storage.objects for select to authenticated
  using (bucket_id = 'concession-logos' and (storage.foldername(name))[1] = (select public.current_concession_id())::text);
create policy "Concession logos: admins upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'concession-logos' and (storage.foldername(name))[1] = (select public.current_concession_id())::text
    and public.has_role((select auth.uid()), 'admin'));
create policy "Concession logos: admins update" on storage.objects for update to authenticated
  using (bucket_id = 'concession-logos' and (storage.foldername(name))[1] = (select public.current_concession_id())::text
    and public.has_role((select auth.uid()), 'admin'))
  with check (bucket_id = 'concession-logos' and (storage.foldername(name))[1] = (select public.current_concession_id())::text
    and public.has_role((select auth.uid()), 'admin'));
create policy "Concession logos: admins delete" on storage.objects for delete to authenticated
  using (bucket_id = 'concession-logos' and (storage.foldername(name))[1] = (select public.current_concession_id())::text
    and public.has_role((select auth.uid()), 'admin'));