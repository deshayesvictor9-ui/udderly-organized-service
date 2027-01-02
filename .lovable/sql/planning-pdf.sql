-- Agenda : import du planning hebdomadaire PDF (export Google Agenda).
-- À exécuter en entier dans l'éditeur SQL Supabase. Transactionnel et réexécutable ; aucune donnée existante n'est modifiée.
-- Tant qu'il n'est pas lancé, l'import est désactivé et le reste de l'Agenda fonctionne comme avant.
begin;

-- Créneaux de l'agenda. Seuls ceux marqués « planning_pdf » sont remplacés par une nouvelle importation.
create table if not exists public.planning_evenements (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null references public.concessions(id) on delete cascade,
  source text not null default 'manuel' check (source in ('manuel', 'planning_pdf')),
  semaine_planning date,
  jour date not null,
  heure_debut time,
  heure_fin time,
  technicien_id uuid references public.profiles(id) on delete set null,
  technicien_nom text not null default '',
  titre text not null,
  ferme_id uuid references public.fermes(id) on delete set null,
  type text not null default 'autre' check (type in ('entretien', 'depannage', 'contrat', 'recup', 'compresseur', 'prepa_mer', 'autre')),
  couleur text,
  created_at timestamptz not null default now(),
  check (source <> 'planning_pdf' or semaine_planning is not null)
);
create index if not exists planning_evenements_jour on public.planning_evenements (concession_id, jour);

-- Une ligne par semaine importée : bandeaux de la semaine et journal du dernier import.
create table if not exists public.planning_imports (
  concession_id uuid not null references public.concessions(id) on delete cascade,
  semaine_planning date not null,
  bandeaux jsonb not null default '[]'::jsonb,
  nom_fichier text not null,
  nb_evenements integer not null default 0,
  origine text not null check (origine in ('webhook', 'manuel')),
  expediteur text,
  objet text,
  recu_le timestamptz not null,
  importe_le timestamptz not null default now(),
  primary key (concession_id, semaine_planning)
);

-- Plafond journalier des analyses (appel payant à Gemini).
create table if not exists public.planning_pdf_usage (
  concession_id uuid not null references public.concessions(id) on delete cascade,
  jour date not null,
  appels integer not null default 0,
  primary key (concession_id, jour)
);

-- Réservées au serveur : aucune règle pour les navigateurs, aucun droit.
alter table public.planning_evenements enable row level security;
alter table public.planning_imports enable row level security;
alter table public.planning_pdf_usage enable row level security;
revoke all on public.planning_evenements from anon, authenticated;
revoke all on public.planning_imports from anon, authenticated;
revoke all on public.planning_pdf_usage from anon, authenticated;
grant all on public.planning_evenements to service_role;
grant all on public.planning_imports to service_role;
grant all on public.planning_pdf_usage to service_role;

-- Remplace d'un seul bloc les créneaux importés d'une semaine. Les créneaux saisis à la main ne bougent pas.
create or replace function public.remplacer_planning_semaine(
  p_concession uuid,
  p_semaine date,
  p_evenements jsonb,
  p_bandeaux jsonb,
  p_fichier text,
  p_origine text,
  p_expediteur text,
  p_objet text,
  p_recu_le timestamptz
) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_recu timestamptz;
  v_nb integer;
begin
  if extract(isodow from p_semaine) <> 1 then raise exception 'SEMAINE'; end if;
  if coalesce(jsonb_array_length(p_evenements), 0) = 0 then raise exception 'VIDE'; end if;
  -- Deux imports simultanés de la même semaine passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended(p_concession::text || p_semaine::text, 0));

  select recu_le into v_recu from public.planning_imports where concession_id = p_concession and semaine_planning = p_semaine;
  -- Un e-mail plus ancien arrivé en retard n'écrase pas un planning plus récent.
  if p_origine = 'webhook' and v_recu is not null and v_recu > p_recu_le then
    return jsonb_build_object('ignore', true, 'nb', 0);
  end if;

  delete from public.planning_evenements
   where concession_id = p_concession and source = 'planning_pdf' and semaine_planning = p_semaine;

  -- Un compte ou une ferme d'une autre concession n'est jamais relié.
  insert into public.planning_evenements (concession_id, source, semaine_planning, jour, heure_debut, heure_fin, technicien_id, technicien_nom, titre, ferme_id, type, couleur)
  select p_concession, 'planning_pdf', p_semaine, e.jour, e.heure_debut, e.heure_fin,
         (select p.id from public.profiles p where p.id = e.technicien_id and p.concession_id = p_concession),
         coalesce(e.technicien_nom, ''), e.titre,
         (select f.id from public.fermes f where f.id = e.ferme_id and f.concession_id = p_concession),
         coalesce(e.type, 'autre'), e.couleur
    from jsonb_to_recordset(p_evenements) as e(jour date, heure_debut time, heure_fin time, technicien_id uuid, technicien_nom text, titre text, ferme_id uuid, type text, couleur text)
   where e.jour between p_semaine and p_semaine + 6;
  get diagnostics v_nb = row_count;

  insert into public.planning_imports as i (concession_id, semaine_planning, bandeaux, nom_fichier, nb_evenements, origine, expediteur, objet, recu_le, importe_le)
  values (p_concession, p_semaine, coalesce(p_bandeaux, '[]'::jsonb), p_fichier, v_nb, p_origine, p_expediteur, p_objet, least(p_recu_le, now()), now())
  on conflict (concession_id, semaine_planning) do update
     set bandeaux = excluded.bandeaux, nom_fichier = excluded.nom_fichier, nb_evenements = excluded.nb_evenements,
         origine = excluded.origine, expediteur = excluded.expediteur, objet = excluded.objet,
         recu_le = excluded.recu_le, importe_le = excluded.importe_le;

  return jsonb_build_object('ignore', false, 'nb', v_nb);
end $$;

-- Compte une analyse seulement si la limite n'est pas atteinte (atomique). NULL : refusé.
create or replace function public.planning_pdf_consommer(p_concession uuid, p_jour date, p_limite integer)
returns integer language plpgsql set search_path = public as $$
declare v integer;
begin
  if p_limite <= 0 then return null; end if;
  insert into public.planning_pdf_usage as u (concession_id, jour, appels) values (p_concession, p_jour, 1)
  on conflict (concession_id, jour) do update set appels = u.appels + 1 where u.appels < p_limite
  returning u.appels into v;
  return v;
end $$;

-- Rend l'analyse quand l'IA n'a pas répondu.
create or replace function public.planning_pdf_rendre(p_concession uuid, p_jour date)
returns void language sql set search_path = public as $$
  update public.planning_pdf_usage set appels = greatest(appels - 1, 0) where concession_id = p_concession and jour = p_jour;
$$;

revoke all on function public.remplacer_planning_semaine(uuid, date, jsonb, jsonb, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.planning_pdf_consommer(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.planning_pdf_rendre(uuid, date) from public, anon, authenticated;
grant execute on function public.remplacer_planning_semaine(uuid, date, jsonb, jsonb, text, text, text, text, timestamptz) to service_role;
grant execute on function public.planning_pdf_consommer(uuid, date, integer) to service_role;
grant execute on function public.planning_pdf_rendre(uuid, date) to service_role;

notify pgrst, 'reload schema';

commit;
