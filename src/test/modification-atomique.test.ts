// @vitest-environment node
// Le vrai code serveur et le vrai script SQL, sur une base PostgreSQL jetable : aucun secret, aucune donnée réelle.
import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaisieModificationValidee } from "@/lib/interventions.functions";
import { CONCURRENT, modifierRapport } from "@/lib/modification.server";

const etat = vi.hoisted(() => ({ client: null as unknown, scriptAbsent: false }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return etat.client;
  },
}));
vi.mock("@/lib/a-redonner.server", () => ({ synchroniserEmprunts: vi.fn(async () => true) }));
vi.mock("@/lib/stock-camion.server", () => ({ suivreIntervention: vi.fn(async () => true) }));
vi.mock("@/lib/suppressions.server", () => ({ retirerPhotos: vi.fn(async () => undefined) }));

let dossier = "";
let demarre = false;
const root = process.getuid?.() === 0;
let postgresBin = "";
const executer = (outil: string, args: string[]) => {
  const chemin = postgresBin ? join(postgresBin, outil) : outil;
  return execFileSync(root ? "runuser" : chemin, root ? ["-u", "nobody", "--", chemin, ...args] : args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
};
const sql = (texte: string) => execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-h", dossier, "-p", "5432", "-U", "postgres", "postgres"], { input: texte, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [a, b] = [id(1), id(2)];
const [moi, paul, etranger, superA] = [id(11), id(12), id(13), id(14)];
const [ferme, autreFerme] = [id(21), id(22)];
const [r1, r2, ailleurs] = [id(31), id(32), id(33)];
const [rapport, preventif] = [id(41), id(42)];

// ---------------------------------------------------------------------------
// Client Supabase minimal branché sur la base jetable (rôle serveur).
// ---------------------------------------------------------------------------
type Reponse = { data: unknown; error: { message: string; code: string } | null };
const lit = (v: unknown) => (v === null || v === undefined ? "NULL" : `$q$${String(v)}$q$`);
const json = (v: unknown) => (v === null || v === undefined ? "NULL::jsonb" : `$j$${JSON.stringify(v)}$j$::jsonb`);
function lancer(requete: string): Reponse {
  try {
    const sortie = sql(`SET ROLE service_role; ${requete}`);
    return { data: sortie ? JSON.parse(sortie) : null, error: null };
  } catch (e) {
    const texte = String((e as { stderr?: string }).stderr ?? e);
    return { data: null, error: { message: /ERROR:\s+(.*)/.exec(texte)?.[1] ?? texte, code: "P0001" } };
  }
}

function table(nom: string) {
  const filtres: string[] = [];
  let action: "select" | "update" | "insert" | "delete" = "select";
  let valeurs: Record<string, unknown>[] = [];
  const lancerTable = (): Reponse => {
    const ou = filtres.length ? `WHERE ${filtres.join(" AND ")}` : "";
    const colonnes = Object.keys(valeurs[0] ?? {}).join(", ");
    const ecriture = {
      update: () => `UPDATE public.${nom} AS t SET (${colonnes}) = (SELECT ${colonnes} FROM jsonb_populate_record(NULL::public.${nom}, ${json(valeurs[0])})) ${ou}`,
      insert: () => `INSERT INTO public.${nom} AS t (${colonnes}) SELECT ${colonnes} FROM jsonb_populate_recordset(NULL::public.${nom}, ${json(valeurs)})`,
      delete: () => `DELETE FROM public.${nom} AS t ${ou}`,
    };
    return lancer(action === "select" ? `SELECT coalesce(json_agg(t), '[]') FROM public.${nom} t ${ou};` : `WITH t AS (${ecriture[action]()} RETURNING t.*) SELECT coalesce(json_agg(t), '[]') FROM t;`);
  };
  const premier = async () => {
    const r = lancerTable();
    return r.error ? r : { data: (r.data as unknown[])[0] ?? null, error: null };
  };
  const q = {
    select: () => q,
    order: () => q,
    limit: () => q,
    or: () => q,
    eq: (c: string, v: unknown) => (filtres.push(`t.${c}::text = ${lit(v)}`), q),
    in: (c: string, v: unknown[]) => (filtres.push(v.length ? `t.${c}::text IN (${v.map(lit).join(",")})` : "false"), q),
    update: (v: Record<string, unknown>) => ((action = "update"), (valeurs = [v]), q),
    insert: (v: Record<string, unknown>[]) => ((action = "insert"), (valeurs = v), q),
    delete: () => ((action = "delete"), q),
    maybeSingle: premier,
    single: premier,
    then: (ok: (r: Reponse) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(lancerTable()).then(ok, ko),
  };
  return q;
}

type Args = Record<string, unknown>;
const appelTransaction = (p: Args) =>
  `SELECT public.modifier_intervention(${lit(p["p_actor"])}::uuid, ${lit(p["p_id"])}::uuid, ${lit(p["p_revision"])}::integer, ${lit(p["p_envoi"])}::uuid, ${json(p["p_rapport"])}, ${json(p["p_pieces"])}, ${p["p_contenu_change"]}, ${json(p["p_horaires"])}, ${json(p["p_suivi"])});`;
const appels: string[] = [];
etat.client = {
  from: table,
  rpc: async (nom: string, p: Args = {}): Promise<Reponse> => {
    appels.push(nom);
    if (nom === "etat_acces") return { data: { concession_id: a, concession_active: true, est_super_admin: false }, error: null };
    if (etat.scriptAbsent && nom !== "corriger_horaires_intervention") return { data: null, error: { code: "PGRST202", message: "fonction absente" } };
    if (nom === "modifier_intervention") return lancer(appelTransaction(p));
    if (nom === "corriger_horaires_intervention")
      return lancer(`SELECT to_json(public.corriger_horaires_intervention(${lit(p["p_actor"])}::uuid, ${lit(p["p_id"])}::uuid, ${p["p_is_on_call"]}, ${lit(p["p_start_time"])}, ${lit(p["p_end_time"])}, ${lit(p["p_reason"])}, ${json(p["p_entries"])})::text);`);
    return { data: null, error: { code: "PGRST202", message: "fonction absente" } };
  },
};

// ---------------------------------------------------------------------------
const piece = (reference: string, quantite = 1): SaisieModificationValidee["pieces"][number] => ({ reference, designation: reference, quantite, aRecommander: false, sousGarantie: false, equipementId: r1, garantieAuto: false, posePrecedente: null });
const saisie = (autre: Partial<SaisieModificationValidee> = {}): SaisieModificationValidee => ({
  id: rapport, equipementIds: [r1], autre: false, autreLibelle: "", date: "2026-05-04", type: "depannage", dureeMinutes: null, compteRendu: "Ancien texte du rapport", clientPresent: null,
  remarques: "", numeroVisite: null, astreinte: false, heureDebut: "", heureFin: "", motif: "", photos: [], pieces: [piece("REF-1")], emprunts: null, revision: 0, envoiId: id(90), ...autre,
});
const modifier = (autre: Partial<SaisieModificationValidee> = {}, compte = moi) => modifierRapport(etat.client as never, compte, saisie(autre));
type Ligne = Record<string, unknown>;
const lire = (quoi: string) => JSON.parse(sql(`SELECT coalesce(json_agg(t), '[]') FROM (${quoi}) t;`)) as Ligne[];
const ligne = (i = rapport) => lire(`SELECT * FROM interventions WHERE id = '${i}'`)[0]!;
const pieces = () => lire(`SELECT id, part_ref, quantity FROM intervention_parts WHERE intervention_id = '${rapport}' ORDER BY part_ref`);
const toutEtat = () => JSON.stringify(["interventions", "intervention_parts", "fermes", "equipements", "on_call_entries"].map((t) => lire(`SELECT * FROM ${t} ORDER BY 1`)));

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-modif-"));
  chmodSync(dossier, 0o755);
  if (root) chownSync(dossier, 65534, 65534);
  executer("initdb", ["-D", join(dossier, "data"), "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
  executer("pg_ctl", ["-D", join(dossier, "data"), "-l", join(dossier, "postgres.log"), "-o", `-F -k ${dossier} -c listen_addresses=''`, "-w", "start"]);
  demarre = true;
  // Schéma, contraintes et fonctions repris de la base réelle, limités à ce que la modification touche.
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE concessions (id uuid PRIMARY KEY, is_active boolean NOT NULL DEFAULT true, statut text NOT NULL DEFAULT 'active');
    CREATE TABLE profiles (id uuid PRIMARY KEY, concession_id uuid NOT NULL, full_name text NOT NULL DEFAULT 'Tech', actif boolean NOT NULL DEFAULT true);
    CREATE TABLE super_admins (user_id uuid PRIMARY KEY, inspected_concession_id uuid);
    CREATE TABLE user_roles (user_id uuid, role text);
    CREATE FUNCTION has_role(_user_id uuid, _role text) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id = _user_id AND role = _role) $$;
    CREATE TABLE fermes (id uuid PRIMARY KEY, concession_id uuid NOT NULL, name text NOT NULL, last_maintenance_date date, next_maintenance_date date, last_kit_number smallint, next_kit_number smallint);
    CREATE TABLE equipements (id uuid PRIMARY KEY, concession_id uuid NOT NULL, ferme_id uuid NOT NULL, category text NOT NULL DEFAULT 'Robot de traite', last_maintenance_date date, next_maintenance_date date, last_kit_number smallint, next_kit_number smallint);
    CREATE TABLE interventions (id uuid PRIMARY KEY, concession_id uuid NOT NULL, equipement_id uuid, equipement_ids uuid[] NOT NULL DEFAULT '{}', ferme_id uuid, other_equipment_label text, tech_id uuid, tech_name text NOT NULL DEFAULT 'Tech',
      date date NOT NULL, type text NOT NULL CHECK (type IN ('depannage','preventif','conseil_performance')), duration_minutes integer, problem_description text NOT NULL DEFAULT '', work_done text NOT NULL DEFAULT '', maintenance_remarks text NOT NULL DEFAULT '',
      preventive_visit_number integer CHECK (preventive_visit_number IS NULL OR (preventive_visit_number BETWEEN 1 AND 12 AND type = 'preventif')), photo_urls text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photo_urls) <= 3),
      is_on_call boolean NOT NULL DEFAULT false, start_time text, end_time text, processed_erp boolean NOT NULL DEFAULT false, revision_brouillon integer NOT NULL DEFAULT 0);
    CREATE TABLE intervention_parts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), concession_id uuid NOT NULL, intervention_id uuid NOT NULL, part_ref text NOT NULL, part_name text NOT NULL DEFAULT '', quantity integer NOT NULL CHECK (quantity > 0),
      to_reorder boolean NOT NULL DEFAULT false, under_warranty boolean NOT NULL DEFAULT false, equipement_id uuid, is_warranty_auto boolean NOT NULL DEFAULT false, warranty_previous_date date);
    CREATE TABLE on_call_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), concession_id uuid NOT NULL, tech_id uuid NOT NULL, tech_name text, intervention_id uuid, ferme_name text NOT NULL DEFAULT '', entry_date date NOT NULL, start_time text NOT NULL DEFAULT '', end_time text NOT NULL DEFAULT '', duration_minutes integer NOT NULL, period_type text NOT NULL CHECK (period_type IN ('semaine_hors_horaires','weekend')), reason text NOT NULL DEFAULT '');
    CREATE FUNCTION corriger_horaires_intervention(p_actor uuid, p_id uuid, p_is_on_call boolean, p_start_time text, p_end_time text, p_reason text, p_entries jsonb) RETURNS void LANGUAGE plpgsql SET search_path = public AS $f$
    declare v_i public.interventions%rowtype; v_ferme text; v_concession uuid;
    begin
     select concession_id into v_concession from public.profiles where id=p_actor;
     select * into v_i from public.interventions where id=p_id and concession_id=v_concession;
     if v_i.id is null or v_i.tech_id is null or not (v_i.tech_id=p_actor or public.has_role(p_actor,'admin')) then raise exception 'Modification non autorisée'; end if;
     update public.interventions set is_on_call=coalesce(p_is_on_call,false), start_time=nullif(btrim(coalesce(p_start_time,'')),''), end_time=nullif(btrim(coalesce(p_end_time,'')), '') where id=v_i.id;
     delete from public.on_call_entries where intervention_id=v_i.id and concession_id=v_i.concession_id;
     if coalesce(p_is_on_call,false) then
     select f.name into v_ferme from public.equipements e join public.fermes f on f.id=e.ferme_id and f.concession_id=e.concession_id where e.id=v_i.equipement_id;
     insert into public.on_call_entries(concession_id,tech_id,tech_name,intervention_id,ferme_name,entry_date,start_time,end_time,duration_minutes,period_type,reason)
     select v_i.concession_id,v_i.tech_id,v_i.tech_name,v_i.id,coalesce(v_ferme,''),x.entry_date,coalesce(x.start_time,''),coalesce(x.end_time,''),greatest(coalesce(x.duration_minutes,0),0),x.period_type,left(coalesce(p_reason,''),500)
     from jsonb_to_recordset(coalesce(p_entries,'[]'::jsonb)) as x(entry_date date,start_time text,end_time text,duration_minutes integer,period_type text);
     end if;
    end; $f$;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
  `);
  const script = readFileSync(".lovable/sql/rpc-modifier-intervention.sql", "utf8");
  sql(script);
  sql(script); // réexécutable
}, 30_000);

beforeEach(() => {
  etat.scriptAbsent = false;
  appels.length = 0;
  // Un rapport « d'avant » : texte dans work_done, pas de liste de robots, pas de durée, déjà saisi dans Codial.
  sql(`
    DROP TRIGGER IF EXISTS panne ON on_call_entries;
    TRUNCATE concessions, profiles, super_admins, user_roles, fermes, equipements, interventions, intervention_parts, on_call_entries;
    INSERT INTO concessions(id) VALUES ('${a}'), ('${b}');
    INSERT INTO profiles(id, concession_id) VALUES ('${moi}', '${a}'), ('${paul}', '${a}'), ('${etranger}', '${b}'), ('${superA}', '${a}');
    INSERT INTO super_admins VALUES ('${superA}', '${b}');
    INSERT INTO fermes(id, concession_id, name, last_maintenance_date, last_kit_number) VALUES ('${ferme}', '${a}', 'GAEC des Prés', '2026-06-01', 3), ('${autreFerme}', '${b}', 'Ailleurs', NULL, NULL);
    INSERT INTO equipements(id, concession_id, ferme_id, last_maintenance_date, last_kit_number) VALUES ('${r1}', '${a}', '${ferme}', '2026-06-01', 3), ('${r2}', '${a}', '${ferme}', '2026-06-01', 3), ('${ailleurs}', '${b}', '${autreFerme}', NULL, NULL);
    INSERT INTO interventions(id, concession_id, equipement_id, ferme_id, tech_id, date, type, work_done, processed_erp) VALUES ('${rapport}', '${a}', '${r1}', '${ferme}', '${moi}', '2026-05-04', 'depannage', 'Ancien texte du rapport', true);
    INSERT INTO interventions(id, concession_id, equipement_id, ferme_id, tech_id, date, type, problem_description, preventive_visit_number) VALUES ('${preventif}', '${a}', '${r1}', '${ferme}', '${moi}', '2026-06-01', 'preventif', 'Visite', 3);
    INSERT INTO intervention_parts(concession_id, intervention_id, part_ref, part_name, quantity, equipement_id) VALUES ('${a}', '${rapport}', 'REF-1', 'REF-1', 1, '${r1}');
  `);
});

afterAll(() => {
  if (!dossier) return;
  try {
    if (demarre) executer("pg_ctl", ["-D", join(dossier, "data"), "-w", "stop"]);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});

describe("modification en une seule transaction", () => {
  it("ancien rapport enregistré sans rien changer : texte conservé, pièces intactes, toujours « Saisi »", async () => {
    const avant = pieces();
    expect(await modifier()).toEqual({ ok: true, emprunts: true });
    expect(ligne()).toMatchObject({ problem_description: "Ancien texte du rapport", work_done: "", equipement_ids: [r1], processed_erp: true, modified_after_erp: false, revision_brouillon: 1 });
    expect(pieces()).toEqual(avant);
    expect(appels).not.toContain("invalider_brouillon_intervention");
  });

  it("texte et pièces partent ensemble, et le rapport saisi repasse « À saisir »", async () => {
    expect(await modifier({ compteRendu: "Pompe changée", pieces: [piece("REF-2", 2), piece("REF-3")] })).toMatchObject({ ok: true, aResaisir: true });
    expect(ligne()).toMatchObject({ problem_description: "Pompe changée", processed_erp: false, modified_after_erp: true });
    expect(pieces().map((p) => [p["part_ref"], p["quantity"]])).toEqual([["REF-2", 2], ["REF-3", 1]]);
  });

  it("des pièces seules modifiées suffisent à renvoyer le rapport au secrétariat", async () => {
    expect(await modifier({ pieces: [piece("REF-1", 3)] })).toMatchObject({ ok: true, aResaisir: true });
  });

  it("une panne à la toute dernière étape n'enregistre rien du tout", async () => {
    sql(`CREATE OR REPLACE FUNCTION tomber() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'panne'; END$$;
         CREATE TRIGGER panne BEFORE INSERT ON on_call_entries FOR EACH ROW EXECUTE FUNCTION tomber();`);
    const avant = toutEtat();
    const r = await modifier({ id: preventif, type: "preventif", date: "2026-07-10", numeroVisite: 5, compteRendu: "Autre", pieces: [piece("REF-9")], astreinte: true, heureDebut: "19:00", heureFin: "20:00" });
    expect(r).toEqual({ ok: false, erreur: "La modification n'a pas pu être enregistrée. Réessayez." });
    expect(toutEtat()).toBe(avant);
  });

  it("une pièce refusée par la base laisse le texte et les anciennes pièces en place", async () => {
    const avant = toutEtat();
    expect((await modifier({ compteRendu: "Nouveau", pieces: [piece("REF-2", 0)] })).ok).toBe(false);
    expect(toutEtat()).toBe(avant);
  });

  it("préventif corrigé : l'échéance de la ferme et des robots suit dans la même transaction", async () => {
    expect((await modifier({ id: preventif, type: "preventif", date: "2026-06-01", numeroVisite: 5, compteRendu: "Visite", pieces: [] })).ok).toBe(true);
    for (const t of ["fermes WHERE id = '" + ferme + "'", `equipements WHERE id = '${r2}'`]) expect(lire(`SELECT * FROM ${t}`)[0]).toMatchObject({ last_maintenance_date: "2026-06-01", last_kit_number: 5 });
  });

  it("astreinte ajoutée : la feuille est écrite avec le rapport", async () => {
    expect((await modifier({ astreinte: true, heureDebut: "19:00", heureFin: "20:00", dureeMinutes: 60 })).ok).toBe(true);
    expect(ligne()).toMatchObject({ is_on_call: true, start_time: "19:00" });
    expect(lire("SELECT ferme_name, duration_minutes FROM on_call_entries")).toEqual([{ ferme_name: "GAEC des Prés", duration_minutes: 60 }]);
  });

  it("technicien changé : nom posé sur le rapport et sa feuille d'astreinte, et le rapport repasse « À saisir »", async () => {
    const astreinte = { astreinte: true, heureDebut: "19:00", heureFin: "20:00", motif: "Panne" };
    expect(await modifier({ ...astreinte, technicien: "Andy Viot" })).toMatchObject({ ok: true });
    expect(ligne()).toMatchObject({ tech_name: "Andy Viot", tech_id: moi, processed_erp: false });
    expect(lire("SELECT tech_name, tech_id FROM on_call_entries")).toEqual([{ tech_name: "Andy Viot", tech_id: moi }]);
  });

  it("trajet corrigé seul : le rapport et la feuille changent ensemble, sans doubler le trajet", async () => {
    const base = { astreinte: true, heureDebut: "19:00", heureFin: "20:00", dureeMinutes: 60, trajetMinutes: 15 };
    expect((await modifier(base)).ok).toBe(true);
    expect(ligne()["problem_description"]).toContain("Temps de trajet astreinte : 15 min");
    expect(lire("SELECT sum(duration_minutes)::integer AS total FROM on_call_entries")).toEqual([{ total: 75 }]);
    expect((await modifier({ ...base, trajetMinutes: 30 })).ok).toBe(true);
    expect(ligne()["duration_minutes"]).toBe(60);
    expect(ligne()["problem_description"]).toContain("Temps de trajet astreinte : 30 min");
    expect(lire("SELECT sum(duration_minutes)::integer AS total FROM on_call_entries")).toEqual([{ total: 90 }]);
    expect(lire("SELECT count(*)::integer AS n FROM on_call_entries")).toEqual([{ n: 2 }]);
    expect((await modifier({ ...base, trajetMinutes: 0 })).ok).toBe(true);
    expect(ligne()["problem_description"]).not.toContain("Temps de trajet astreinte");
    expect(lire("SELECT sum(duration_minutes)::integer AS total FROM on_call_entries")).toEqual([{ total: 60 }]);
  });

  it("modification concurrente : un second appareil parti de l'ancienne version n'écrase rien", async () => {
    expect((await modifier({ compteRendu: "Premier appareil" })).ok).toBe(true);
    expect(await modifier({ compteRendu: "Second appareil", envoiId: id(91) })).toEqual({ ok: false, erreur: CONCURRENT });
    expect(ligne()["problem_description"]).toBe("Premier appareil");
  });

  it("réponse perdue : le même écran peut réessayer, même avec un ajout, sans pièce en double", async () => {
    await modifier({ compteRendu: "Envoyé", pieces: [piece("REF-2")] });
    expect((await modifier({ compteRendu: "Envoyé et complété", pieces: [piece("REF-2")] })).ok).toBe(true);
    expect(ligne()["problem_description"]).toBe("Envoyé et complété");
    expect(pieces()).toHaveLength(1);
  });

  it("réessai refusé si le rapport a été corrigé ailleurs entre-temps", async () => {
    await modifier({ compteRendu: "Envoyé" });
    sql(`UPDATE interventions SET revision_brouillon = revision_brouillon + 1 WHERE id = '${rapport}'`);
    expect(await modifier({ compteRendu: "Encore" })).toEqual({ ok: false, erreur: CONCURRENT });
  });

  it("la base vérifie elle-même la concession, l'auteur et les robots ; les navigateurs ne peuvent pas l'appeler", () => {
    const appel = (compte: string, robot = r1, contexte = ferme) =>
      appelTransaction({ p_actor: compte, p_id: rapport, p_revision: 0, p_envoi: id(95), p_rapport: { equipement_ids: [robot], ferme_id: contexte, date: "2026-05-04", type: "depannage", photo_urls: [], problem_description: "x", maintenance_remarks: "" }, p_pieces: [], p_contenu_change: true, p_horaires: null, p_suivi: null });
    const avant = toutEtat();
    for (const [requete, refus] of [[appel(etranger), "INTROUVABLE"], [appel(paul), "AUTEUR"], [appel(superA), "CONSULTATION"], [appel(moi, ailleurs), "ROBOT"], [appel(moi, ailleurs, autreFerme), "ROBOT"]] as const) expect(lancer(requete).error?.message).toBe(refus);
    for (const role of ["anon", "authenticated"]) expect(() => sql(`SET ROLE ${role}; ${appel(moi)}`)).toThrow(/permission denied/);
    expect(toutEtat()).toBe(avant);
  });

  it("sans le script, la modification continue de fonctionner comme avant", async () => {
    etat.scriptAbsent = true;
    expect(await modifier({ compteRendu: "Sans script", pieces: [piece("REF-2")] })).toMatchObject({ ok: true, aResaisir: true });
    expect(ligne()).toMatchObject({ problem_description: "Sans script", processed_erp: false });
    expect(pieces().map((p) => p["part_ref"])).toEqual(["REF-2"]);
  });
});

describe("facturation (script facturation.sql)", () => {
  beforeAll(() => {
    const script = readFileSync(".lovable/sql/facturation.sql", "utf8");
    sql(script);
    sql(script); // réexécutable
  });
  const facture = () => ({ rapport: ligne(), pieces: lire(`SELECT part_ref, is_billable, billable_labor_minutes FROM intervention_parts WHERE intervention_id = '${rapport}'`) });

  it("un rapport sans facturation corrigé sans rien changer reste vide et « Saisi »", async () => {
    expect(await modifier()).toEqual({ ok: true, emprunts: true });
    expect(facture().rapport).toMatchObject({ is_full_billable: null, processed_erp: true });
    expect(facture().pieces).toEqual([{ part_ref: "REF-1", is_billable: null, billable_labor_minutes: 0 }]);
  });

  it("enregistre pièces et hors robot en une fois, renvoie « À saisir », puis garde le tout à la correction suivante", async () => {
    const saisi = {
      facturation: { toutFacturer: false, horsRobot: { type: "Autre" as const, precision: "tank", description: "Vidange", minutes: 45 } },
      pieces: [{ ...piece("REF-1"), aFacturer: true, tempsFacturableMinutes: 20 }],
    };
    expect(await modifier(saisi)).toEqual({ ok: true, emprunts: true, aResaisir: true });
    expect(facture().rapport).toMatchObject({ is_full_billable: false, non_robot_type: "Autre — tank", non_robot_description: "Vidange", non_robot_labor_minutes: 45, processed_erp: false });
    expect(facture().pieces).toEqual([{ part_ref: "REF-1", is_billable: true, billable_labor_minutes: 20 }]);
    // Seul le temps hors robot change : le rapport redevient « À saisir ».
    sql(`UPDATE interventions SET processed_erp = true WHERE id = '${rapport}'`);
    const revision = Number(ligne()["revision_brouillon"]);
    const corrige = { ...saisi, facturation: { ...saisi.facturation, horsRobot: { ...saisi.facturation.horsRobot, minutes: 60 } }, revision, envoiId: id(91) };
    expect(await modifier(corrige)).toEqual({ ok: true, emprunts: true, aResaisir: true });
    expect(facture().rapport).toMatchObject({ non_robot_labor_minutes: 60 });
    expect(facture().pieces).toEqual([{ part_ref: "REF-1", is_billable: true, billable_labor_minutes: 20 }]);
  });
});
