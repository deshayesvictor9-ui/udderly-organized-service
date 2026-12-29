-- Lait's Track — Assistant « IA Dépannage » et réglages Super-Admin par concession.
-- À exécuter UNE fois dans Supabase : SQL Editor → coller tout → Run. Relançable sans risque.
-- Ajouts uniquement : aucune donnée existante n'est modifiée ni supprimée.

begin;

create extension if not exists vector with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Recherche en français insensible aux accents (« verin » trouve « vérin »).
do $$
begin
  if not exists (select 1 from pg_ts_config where cfgname = 'francais_sans_accent' and cfgnamespace = 'public'::regnamespace) then
    create text search configuration public.francais_sans_accent (copy = pg_catalog.french);
    alter text search configuration public.francais_sans_accent
      alter mapping for hword, hword_part, word with extensions.unaccent, french_stem;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Réglages par concession, modifiables par le Super-Admin seulement
-- ---------------------------------------------------------------------------
create table if not exists public.concession_options (
  concession_id uuid primary key references public.concessions(id) on delete cascade,
  envoi_mail_client boolean not null default true,
  quota_ia_jour integer not null default 20 check (quota_ia_jour between 0 and 500),
  updated_at timestamptz not null default now()
);
revoke all on public.concession_options from anon, authenticated;
grant select on public.concession_options to authenticated;
grant all on public.concession_options to service_role;
alter table public.concession_options enable row level security;
drop policy if exists "Lire les réglages de sa concession" on public.concession_options;
create policy "Lire les réglages de sa concession" on public.concession_options
  for select to authenticated using (concession_id = (select public.current_concession_id()));

-- ---------------------------------------------------------------------------
-- 2. Texte des documents techniques (les PDF restent sur Cloudflare R2)
-- ---------------------------------------------------------------------------
create table if not exists public.documents_ia_fichiers (
  concession_id uuid not null default public.current_concession_id() references public.concessions(id) on delete cascade,
  chemin text not null,
  nom text not null,
  taille bigint not null default 0,
  pages integer not null default 0,
  morceaux integer not null default 0,
  etat text not null default 'en_cours' check (etat in ('en_cours', 'ok', 'sans_texte')),
  indexe_le timestamptz not null default now(),
  primary key (concession_id, chemin)
);

create table if not exists public.documents_ia_chunks (
  id uuid primary key default gen_random_uuid(),
  concession_id uuid not null default public.current_concession_id(),
  chemin text not null,
  nom text not null,
  page integer not null,
  morceau integer not null default 0,
  contenu text not null,
  recherche tsvector generated always as (
    setweight(to_tsvector('public.francais_sans_accent'::regconfig, translate(chemin, '/_.-', '    ')), 'B')
    || setweight(to_tsvector('public.francais_sans_accent'::regconfig, contenu), 'A')
  ) stored,
  embedding extensions.vector(768),
  created_at timestamptz not null default now(),
  unique (concession_id, chemin, page, morceau),
  foreign key (concession_id, chemin) references public.documents_ia_fichiers (concession_id, chemin) on delete cascade
);
create index if not exists documents_ia_chunks_recherche_idx on public.documents_ia_chunks using gin (recherche);

revoke all on public.documents_ia_fichiers, public.documents_ia_chunks from anon, authenticated;
grant select on public.documents_ia_fichiers, public.documents_ia_chunks to authenticated;
grant all on public.documents_ia_fichiers, public.documents_ia_chunks to service_role;
alter table public.documents_ia_fichiers enable row level security;
alter table public.documents_ia_chunks enable row level security;
drop policy if exists "Lire l'index de sa concession" on public.documents_ia_fichiers;
create policy "Lire l'index de sa concession" on public.documents_ia_fichiers
  for select to authenticated using (concession_id = (select public.current_concession_id()));
drop policy if exists "Lire les passages de sa concession" on public.documents_ia_chunks;
create policy "Lire les passages de sa concession" on public.documents_ia_chunks
  for select to authenticated using (concession_id = (select public.current_concession_id()));

-- ---------------------------------------------------------------------------
-- 3. Conversations (strictement personnelles) et quota quotidien
-- ---------------------------------------------------------------------------
create table if not exists public.ia_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  concession_id uuid not null references public.concessions(id) on delete cascade,
  titre text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id, concession_id)
);
create index if not exists ia_conversations_compte_idx on public.ia_conversations (user_id, concession_id, updated_at desc);

create table if not exists public.ia_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null,
  concession_id uuid not null,
  role text not null check (role in ('question', 'reponse')),
  contenu text not null,
  sources jsonb,
  created_at timestamptz not null default now(),
  foreign key (conversation_id, user_id, concession_id)
    references public.ia_conversations (id, user_id, concession_id) on delete cascade
);
create index if not exists ia_messages_conversation_idx on public.ia_messages (conversation_id, created_at);

create table if not exists public.ia_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  jour date not null,
  questions integer not null default 0,
  primary key (user_id, jour)
);

revoke all on public.ia_conversations, public.ia_messages, public.ia_usage from anon, authenticated;
grant select, delete on public.ia_conversations to authenticated;
grant select on public.ia_messages, public.ia_usage to authenticated;
grant all on public.ia_conversations, public.ia_messages, public.ia_usage to service_role;
alter table public.ia_conversations enable row level security;
alter table public.ia_messages enable row level security;
alter table public.ia_usage enable row level security;

drop policy if exists "Mes conversations : lire" on public.ia_conversations;
create policy "Mes conversations : lire" on public.ia_conversations for select to authenticated
  using (user_id = (select auth.uid()) and concession_id = (select public.current_concession_id()));
drop policy if exists "Mes conversations : supprimer" on public.ia_conversations;
create policy "Mes conversations : supprimer" on public.ia_conversations for delete to authenticated
  using (user_id = (select auth.uid()) and concession_id = (select public.current_concession_id()));
drop policy if exists "Mes messages : lire" on public.ia_messages;
create policy "Mes messages : lire" on public.ia_messages for select to authenticated
  using (user_id = (select auth.uid()) and concession_id = (select public.current_concession_id()));
drop policy if exists "Mon compteur : lire" on public.ia_usage;
create policy "Mon compteur : lire" on public.ia_usage for select to authenticated
  using (user_id = (select auth.uid()));

-- Compte une question seulement si la limite n'est pas atteinte (atomique). NULL : refusée.
create or replace function public.ia_consommer_question(p_user uuid, p_jour date, p_limite integer)
returns integer language plpgsql set search_path = public as $$
declare v integer;
begin
  if p_limite <= 0 then return null; end if;
  insert into public.ia_usage as u (user_id, jour, questions) values (p_user, p_jour, 1)
  on conflict (user_id, jour) do update set questions = u.questions + 1 where u.questions < p_limite
  returning u.questions into v;
  return v;
end $$;

-- Rend la question quand l'IA n'a pas répondu.
create or replace function public.ia_rendre_question(p_user uuid, p_jour date)
returns void language sql set search_path = public as $$
  update public.ia_usage set questions = greatest(questions - 1, 0) where user_id = p_user and jour = p_jour;
$$;

-- ---------------------------------------------------------------------------
-- 4. Recherche dans les documents et dans tout l'historique des dépannages
-- ---------------------------------------------------------------------------
create index if not exists interventions_recherche_ia_idx on public.interventions using gin (
  to_tsvector('public.francais_sans_accent'::regconfig,
    coalesce(problem_description, '') || ' ' || coalesce(work_done, '') || ' ' || coalesce(maintenance_remarks, ''))
);
create index if not exists intervention_parts_recherche_ia_idx on public.intervention_parts using gin (
  to_tsvector('public.francais_sans_accent'::regconfig, coalesce(part_ref, '') || ' ' || coalesce(part_name, ''))
);
create index if not exists intervention_parts_intervention_ia_idx on public.intervention_parts (intervention_id);

-- Passages les plus pertinents : mots (plein texte français) et sens (pgvector), fusionnés.
create or replace function public.ia_chercher_documents(
  p_concession uuid, p_prefixe text, p_question text, p_embedding text default null, p_limite integer default 8)
returns table (chemin text, nom text, page integer, contenu text, score double precision)
language sql stable set search_path = public, extensions as $$
  with q as (
    select nullif(replace(plainto_tsquery('public.francais_sans_accent'::regconfig, p_question)::text, '&', '|'), '')::tsquery as t
  ),
  mots as (
    select c.id, row_number() over (order by ts_rank_cd(c.recherche, q.t, 1) desc, c.id) as rang
    from public.documents_ia_chunks c, q
    where c.concession_id = p_concession and starts_with(c.chemin, p_prefixe) and c.recherche @@ q.t
    order by rang limit 40
  ),
  sens as (
    select s.id, row_number() over () as rang from (
      select c.id from public.documents_ia_chunks c
      where p_embedding is not null and c.embedding is not null
        and c.concession_id = p_concession and starts_with(c.chemin, p_prefixe)
      order by c.embedding <=> p_embedding::extensions.vector
      limit 40
    ) s
  ),
  fusion as (
    select f.id, sum(1.0 / (60 + f.rang))::double precision as score
    from (select id, rang from mots union all select id, rang from sens) f
    group by f.id
  )
  select c.chemin, c.nom, c.page, c.contenu, fusion.score
  from fusion join public.documents_ia_chunks c on c.id = fusion.id
  where c.concession_id = p_concession
  order by fusion.score desc, c.chemin, c.page
  limit least(greatest(p_limite, 1), 40);
$$;

-- Anciens dépannages les plus proches, avec robot et pièces posées. Les mots rares pèsent plus lourd.
create or replace function public.ia_chercher_interventions(
  p_concession uuid, p_question text, p_modele text default null, p_limite integer default 12)
returns table (id uuid, date_intervention date, type_intervention text, modele text, generation text, categorie text,
  probleme text, travaux text, remarques text, pieces jsonb, ferme text, score double precision)
language sql stable set search_path = public as $$
  with mots as (
    select distinct lexeme from unnest(to_tsvector('public.francais_sans_accent'::regconfig, p_question))
  ),
  q as (
    select nullif(string_agg(quote_literal(lexeme), ' | '), '')::tsquery as t from mots
  ),
  trouvees as (
    select i.id from public.interventions i, q
    where i.concession_id = p_concession
      and to_tsvector('public.francais_sans_accent'::regconfig,
        coalesce(i.problem_description, '') || ' ' || coalesce(i.work_done, '') || ' ' || coalesce(i.maintenance_remarks, '')) @@ q.t
    union
    select p.intervention_id from public.intervention_parts p, q
    where p.concession_id = p_concession
      and to_tsvector('public.francais_sans_accent'::regconfig, coalesce(p.part_ref, '') || ' ' || coalesce(p.part_name, '')) @@ q.t
  ),
  candidates as (
    select i.id, i.date, i.type, e.robot_model, e.generation, e.category, i.problem_description, i.work_done,
      i.maintenance_remarks, coalesce(i.ferme_id, e.ferme_id) as ferme_id, pp.pieces,
      to_tsvector('public.francais_sans_accent'::regconfig,
        coalesce(i.problem_description, '') || ' ' || coalesce(i.work_done, '') || ' ' || coalesce(i.maintenance_remarks, '')
        || ' ' || coalesce(pp.texte, '')) as vecteur
    from trouvees t
    join public.interventions i on i.id = t.id and i.concession_id = p_concession
    left join public.equipements e on e.id = i.equipement_id and e.concession_id = p_concession
    left join lateral (
      select jsonb_agg(jsonb_build_object('reference', p.part_ref, 'designation', p.part_name, 'quantite', p.quantity) order by p.part_name) as pieces,
        string_agg(coalesce(p.part_ref, '') || ' ' || coalesce(p.part_name, ''), ' ') as texte
      from public.intervention_parts p where p.intervention_id = i.id and p.concession_id = p_concession
    ) pp on true
    where p_modele is null or e.robot_model is null or e.robot_model = p_modele
  ),
  total as (select count(*)::double precision as n from candidates),
  poids as (
    select m.lexeme, ln(1 + (select n from total) / greatest(count(c.id), 1)) as w
    from mots m left join candidates c on c.vecteur @@ quote_literal(m.lexeme)::tsquery
    group by m.lexeme
  ),
  scores as (
    select c.id, sum(p.w + 0.1 * ts_rank(c.vecteur, quote_literal(p.lexeme)::tsquery, 1))
      + case when p_modele is not null and max(c.robot_model) = p_modele then 0.5 else 0 end as score
    from candidates c join poids p on c.vecteur @@ quote_literal(p.lexeme)::tsquery
    group by c.id
  )
  select c.id, c.date, c.type, c.robot_model, c.generation, c.category, c.problem_description, c.work_done,
    c.maintenance_remarks, coalesce(c.pieces, '[]'::jsonb), f.name, s.score
  from scores s
  join candidates c on c.id = s.id
  left join public.fermes f on f.id = c.ferme_id and f.concession_id = p_concession
  order by s.score desc, c.date desc
  limit least(greatest(p_limite, 1), 30);
$$;

-- Ces fonctions reçoivent la concession en paramètre : seul le serveur de l'application peut les appeler.
revoke all on function public.ia_consommer_question(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.ia_rendre_question(uuid, date) from public, anon, authenticated;
revoke all on function public.ia_chercher_documents(uuid, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.ia_chercher_interventions(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.ia_consommer_question(uuid, date, integer) to service_role;
grant execute on function public.ia_rendre_question(uuid, date) to service_role;
grant execute on function public.ia_chercher_documents(uuid, text, text, text, integer) to service_role;
grant execute on function public.ia_chercher_interventions(uuid, text, text, integer) to service_role;

notify pgrst, 'reload schema';

commit;
