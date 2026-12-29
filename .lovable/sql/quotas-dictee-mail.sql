-- Plafonds journaliers : dictée vocale (Gemini) et mails de rapport (Brevo).
-- À exécuter en entier dans l'éditeur SQL Supabase. Transactionnel et réexécutable ; aucune donnée n'est modifiée.

begin;

create table if not exists public.dictee_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  jour date not null,
  appels integer not null default 0,
  primary key (user_id, jour)
);
create table if not exists public.mail_rapport_usage (
  concession_id uuid not null references public.concessions(id) on delete cascade,
  jour date not null,
  envois integer not null default 0,
  primary key (concession_id, jour)
);

-- Réservées au serveur : aucune règle pour les navigateurs, aucun droit.
alter table public.dictee_usage enable row level security;
alter table public.mail_rapport_usage enable row level security;
revoke all on public.dictee_usage from anon, authenticated;
revoke all on public.mail_rapport_usage from anon, authenticated;
grant all on public.dictee_usage to service_role;
grant all on public.mail_rapport_usage to service_role;

-- Compte un appel seulement si la limite n'est pas atteinte (atomique). NULL : refusé.
create or replace function public.dictee_consommer_appel(p_user uuid, p_jour date, p_limite integer)
returns integer language plpgsql set search_path = public as $$
declare v integer;
begin
  if p_limite <= 0 then return null; end if;
  insert into public.dictee_usage as u (user_id, jour, appels) values (p_user, p_jour, 1)
  on conflict (user_id, jour) do update set appels = u.appels + 1 where u.appels < p_limite
  returning u.appels into v;
  return v;
end $$;

-- Rend l'appel quand l'IA n'a pas répondu.
create or replace function public.dictee_rendre_appel(p_user uuid, p_jour date)
returns void language sql set search_path = public as $$
  update public.dictee_usage set appels = greatest(appels - 1, 0) where user_id = p_user and jour = p_jour;
$$;

create or replace function public.mail_rapport_consommer(p_concession uuid, p_jour date, p_limite integer)
returns integer language plpgsql set search_path = public as $$
declare v integer;
begin
  if p_limite <= 0 then return null; end if;
  insert into public.mail_rapport_usage as u (concession_id, jour, envois) values (p_concession, p_jour, 1)
  on conflict (concession_id, jour) do update set envois = u.envois + 1 where u.envois < p_limite
  returning u.envois into v;
  return v;
end $$;

-- Rend l'envoi quand le mail n'est pas parti.
create or replace function public.mail_rapport_rendre(p_concession uuid, p_jour date)
returns void language sql set search_path = public as $$
  update public.mail_rapport_usage set envois = greatest(envois - 1, 0) where concession_id = p_concession and jour = p_jour;
$$;

revoke all on function public.dictee_consommer_appel(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.dictee_rendre_appel(uuid, date) from public, anon, authenticated;
revoke all on function public.mail_rapport_consommer(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.mail_rapport_rendre(uuid, date) from public, anon, authenticated;
grant execute on function public.dictee_consommer_appel(uuid, date, integer) to service_role;
grant execute on function public.dictee_rendre_appel(uuid, date) to service_role;
grant execute on function public.mail_rapport_consommer(uuid, date, integer) to service_role;
grant execute on function public.mail_rapport_rendre(uuid, date) to service_role;

-- Les notifications passent par le serveur (`push.server.ts`) : plus aucun accès direct depuis un navigateur.
drop policy if exists push_subscriptions_manage_own on public.push_subscriptions;
drop policy if exists push_subscriptions_select_concession on public.push_subscriptions;
revoke all on public.push_subscriptions from anon, authenticated;

notify pgrst, 'reload schema';

commit;
