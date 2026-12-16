create type public.app_role as enum ('admin', 'tech', 'secretaire');

-- concessions
create table public.concessions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
grant select on public.concessions to authenticated;
grant all on public.concessions to service_role;
alter table public.concessions enable row level security;

-- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  concession_id uuid not null references public.concessions(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  unique (id, concession_id)
);
create index profiles_concession_id_idx on public.profiles (concession_id);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

-- user_roles
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

-- helper functions (security definer: no RLS recursion)
create or replace function public.current_concession_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select concession_id from public.profiles where id = auth.uid()
$$;
revoke execute on function public.current_concession_id() from public, anon;
grant execute on function public.current_concession_id() to authenticated, service_role;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Members read their concession" on public.concessions
  for select to authenticated using (id = (select public.current_concession_id()));

create policy "Members read profiles of their concession" on public.profiles
  for select to authenticated using (concession_id = (select public.current_concession_id()));

create policy "Members read roles of their concession" on public.user_roles
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = user_roles.user_id
        and p.concession_id = (select public.current_concession_id())
    )
  );

-- fermes
create table public.fermes (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null default public.current_concession_id() references public.concessions(id) on delete cascade,
  name text not null,
  city text not null default '',
  phone text not null default '',
  access_notes text not null default '',
  created_at timestamptz not null default now(),
  unique (id, concession_id)
);
create index fermes_concession_id_idx on public.fermes (concession_id);
grant select, insert, update on public.fermes to authenticated;
grant all on public.fermes to service_role;
alter table public.fermes enable row level security;
create policy "Members read fermes" on public.fermes
  for select to authenticated using (concession_id = (select public.current_concession_id()));
create policy "Members create fermes" on public.fermes
  for insert to authenticated with check (concession_id = (select public.current_concession_id()));
create policy "Members update fermes" on public.fermes
  for update to authenticated using (concession_id = (select public.current_concession_id()))
  with check (concession_id = (select public.current_concession_id()));

-- equipements
create table public.equipements (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null default public.current_concession_id() references public.concessions(id) on delete cascade,
  ferme_id uuid not null,
  name text not null,
  category text not null default 'Autre'
    check (category in ('Robot de traite', 'Système de désinfection', 'Groupe de vide', 'Tank', 'Compresseur', 'Autre')),
  serial_number text not null default '',
  tech_notes text not null default '',
  created_at timestamptz not null default now(),
  unique (id, concession_id),
  foreign key (ferme_id, concession_id) references public.fermes (id, concession_id) on delete cascade
);
create index equipements_concession_id_idx on public.equipements (concession_id);
create index equipements_ferme_id_idx on public.equipements (ferme_id, concession_id);
grant select, insert, update on public.equipements to authenticated;
grant all on public.equipements to service_role;
alter table public.equipements enable row level security;
create policy "Members read equipements" on public.equipements
  for select to authenticated using (concession_id = (select public.current_concession_id()));
create policy "Members create equipements" on public.equipements
  for insert to authenticated with check (concession_id = (select public.current_concession_id()));
create policy "Members update equipements" on public.equipements
  for update to authenticated using (concession_id = (select public.current_concession_id()))
  with check (concession_id = (select public.current_concession_id()));

-- interventions
create table public.interventions (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null default public.current_concession_id() references public.concessions(id) on delete cascade,
  equipement_id uuid not null,
  tech_id uuid,
  tech_name text not null,
  date date not null default current_date,
  type text not null check (type in ('depannage', 'preventif')),
  duration_minutes integer check (duration_minutes is null or duration_minutes >= 0),
  problem_description text not null default '',
  work_done text not null default '',
  maintenance_remarks text not null default '',
  processed_erp boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, concession_id),
  foreign key (equipement_id, concession_id) references public.equipements (id, concession_id) on delete cascade,
  foreign key (tech_id, concession_id) references public.profiles (id, concession_id) on delete set null (tech_id)
);
create index interventions_concession_date_idx on public.interventions (concession_id, date desc);
create index interventions_equipement_id_idx on public.interventions (equipement_id, concession_id);
create index interventions_tech_id_idx on public.interventions (tech_id, concession_id);
grant select, insert on public.interventions to authenticated;
grant update (processed_erp) on public.interventions to authenticated;
grant all on public.interventions to service_role;
alter table public.interventions enable row level security;
create policy "Members read interventions" on public.interventions
  for select to authenticated using (concession_id = (select public.current_concession_id()));
create policy "Members create interventions" on public.interventions
  for insert to authenticated with check (
    concession_id = (select public.current_concession_id())
    and (tech_id is null or tech_id = (select auth.uid()))
  );
create policy "Members update interventions" on public.interventions
  for update to authenticated using (concession_id = (select public.current_concession_id()))
  with check (concession_id = (select public.current_concession_id()));

-- intervention_parts
create table public.intervention_parts (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null default public.current_concession_id() references public.concessions(id) on delete cascade,
  intervention_id uuid not null,
  part_ref text not null,
  part_name text not null default '',
  quantity integer not null default 1 check (quantity > 0),
  to_reorder boolean not null default false,
  foreign key (intervention_id, concession_id) references public.interventions (id, concession_id) on delete cascade
);
create index intervention_parts_concession_id_idx on public.intervention_parts (concession_id);
create index intervention_parts_intervention_id_idx on public.intervention_parts (intervention_id, concession_id);
grant select, insert on public.intervention_parts to authenticated;
grant all on public.intervention_parts to service_role;
alter table public.intervention_parts enable row level security;
create policy "Members read parts" on public.intervention_parts
  for select to authenticated using (concession_id = (select public.current_concession_id()));
create policy "Members create parts" on public.intervention_parts
  for insert to authenticated with check (concession_id = (select public.current_concession_id()));

-- Intervention + parts saved together (runs as the caller: RLS applies)
create or replace function public.creer_intervention(
  p_equipement_id uuid,
  p_date date,
  p_type text,
  p_tech_name text,
  p_duration_minutes integer,
  p_problem_description text,
  p_work_done text,
  p_maintenance_remarks text,
  p_parts jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.interventions
    (equipement_id, tech_id, tech_name, date, type, duration_minutes, problem_description, work_done, maintenance_remarks)
  values (
    p_equipement_id, auth.uid(), p_tech_name, p_date, p_type,
    case when p_type = 'depannage' then p_duration_minutes end,
    case when p_type = 'depannage' then coalesce(p_problem_description, '') else '' end,
    coalesce(p_work_done, ''),
    case when p_type = 'preventif' then coalesce(p_maintenance_remarks, '') else '' end
  )
  returning id into v_id;

  insert into public.intervention_parts (intervention_id, part_ref, part_name, quantity, to_reorder)
  select v_id, trim(x.part_ref), coalesce(trim(x.part_name), ''), greatest(coalesce(x.quantity, 1), 1), coalesce(x.to_reorder, false)
  from jsonb_to_recordset(coalesce(p_parts, '[]'::jsonb))
    as x(part_ref text, part_name text, quantity integer, to_reorder boolean)
  where coalesce(trim(x.part_ref), '') <> '';

  return v_id;
end;
$$;
revoke execute on function public.creer_intervention(uuid, date, text, text, integer, text, text, text, jsonb) from public, anon;
grant execute on function public.creer_intervention(uuid, date, text, text, integer, text, text, text, jsonb) to authenticated;

-- Signup: create the concession, profile and role.
-- A member added by an admin carries concession_id/role in app metadata, which only the server can set.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_concession uuid;
  v_role public.app_role := 'admin';
begin
  if coalesce(new.raw_app_meta_data, '{}'::jsonb) ? 'concession_id' then
    v_concession := (new.raw_app_meta_data ->> 'concession_id')::uuid;
    v_role := case new.raw_app_meta_data ->> 'role'
      when 'secretaire' then 'secretaire'::public.app_role
      else 'tech'::public.app_role
    end;
  else
    insert into public.concessions (name)
    values (left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'concession_name'), ''), 'Ma concession'), 200))
    returning id into v_concession;
  end if;

  insert into public.profiles (id, concession_id, full_name)
  values (new.id, v_concession, left(coalesce(trim(new.raw_user_meta_data ->> 'full_name'), ''), 200));

  insert into public.user_roles (user_id, role) values (new.id, v_role);
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();