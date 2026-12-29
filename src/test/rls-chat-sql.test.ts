// @vitest-environment node
// PostgreSQL jetable uniquement ; ce test ne lit aucun secret ni la base de l'application.
import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TITRE_CANAL_GENERAL } from "@/lib/traite";

const script = readFileSync(".lovable/sql/fix-rls-chat.sql", "utf8");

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
// Concession A : deux techniciens, un admin, un compte désactivé. Concession B : un technicien.
const [a, b] = [id(1), id(2)];
const [alice, bruno, admin, parti, chloe] = [id(11), id(12), id(13), id(14), id(15)];
const [general, techniciens, prive, ailleurs] = [id(21), id(22), id(23), id(24)];

/**
 * Exécute une requête comme le ferait un navigateur connecté. Les droits de table sont rendus le temps de la
 * transaction (annulée ensuite) pour éprouver les règles elles-mêmes, pas seulement l'absence de droits.
 */
const commeCompte = (moi: string, requete: string) =>
  sql(`BEGIN;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_rooms, public.chat_members, public.chat_messages TO authenticated;
    SELECT set_config('request.jwt.claim.sub', '${moi}', true) \\g /dev/null
    SET LOCAL ROLE authenticated;
    ${requete}
    ROLLBACK;`);
const salonsVus = (moi: string) => commeCompte(moi, "SELECT coalesce(string_agg(id::text, ',' ORDER BY id), '') FROM public.chat_rooms;").split(",").filter(Boolean);
const messagesVus = (moi: string, salon: string) => Number(commeCompte(moi, `SELECT count(*) FROM public.chat_messages WHERE room_id = '${salon}';`));
const lignesTouchees = (moi: string, requete: string) => Number(commeCompte(moi, `WITH t AS (${requete} RETURNING 1) SELECT count(*) FROM t;`));
const ecrire = (moi: string, salon: string, concession: string, auteur = moi) => () =>
  commeCompte(moi, `INSERT INTO public.chat_messages(room_id, concession_id, sender_id, body) VALUES ('${salon}', '${concession}', '${auteur}', 'essai');`);
const REFUS = /row-level security/;
const etatDonnees = () => sql("SELECT (SELECT count(*) FROM public.chat_rooms) || '/' || (SELECT count(*) FROM public.chat_members) || '/' || (SELECT md5(string_agg(m::text, '' ORDER BY m.id)) FROM public.chat_messages m);");
let avant = "";

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-rls-"));
  chmodSync(dossier, 0o755);
  if (root) chownSync(dossier, 65534, 65534);
  executer("initdb", ["-D", join(dossier, "data"), "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
  executer("pg_ctl", ["-D", join(dossier, "data"), "-l", join(dossier, "postgres.log"), "-o", `-F -k ${dossier} -c listen_addresses=''`, "-w", "start"]);
  demarre = true;
  // Reproduit les fonctions d'accès, les droits et les anciennes règles de la base réelle.
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('admin', 'tech', 'secretaire');
    CREATE TABLE public.concessions (id uuid PRIMARY KEY, is_active boolean NOT NULL DEFAULT true);
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, concession_id uuid NOT NULL, actif boolean NOT NULL DEFAULT true);
    CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.super_admins (user_id uuid PRIMARY KEY, inspected_concession_id uuid);
    CREATE FUNCTION public.compte_actif() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id = auth.uid() AND actif) $$;
    CREATE FUNCTION public.current_concession_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT c.id FROM public.profiles p JOIN public.concessions c ON c.id = coalesce((SELECT sa.inspected_concession_id FROM public.super_admins sa WHERE sa.user_id = p.id), p.concession_id) WHERE p.id = auth.uid() AND p.actif AND c.is_active LIMIT 1 $$;
    CREATE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.super_admins WHERE user_id = auth.uid()) $$;
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
    CREATE TABLE public.chat_rooms (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), concession_id uuid NOT NULL, kind text NOT NULL CHECK (kind IN ('technicians', 'direct')), title text, created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.chat_members (room_id uuid NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE, user_id uuid NOT NULL, joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (room_id, user_id));
    CREATE TABLE public.chat_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE, concession_id uuid NOT NULL, sender_id uuid NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
    GRANT ALL ON public.chat_rooms, public.chat_members, public.chat_messages TO anon, authenticated, service_role;
    GRANT SELECT ON public.profiles, public.user_roles, public.super_admins TO authenticated;
    ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.chat_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY chat_rooms_concession ON public.chat_rooms USING (concession_id IN (SELECT concession_id FROM public.profiles WHERE id = auth.uid()));
    CREATE POLICY chat_members_access ON public.chat_members USING (room_id IN (SELECT id FROM public.chat_rooms));
    CREATE POLICY chat_messages_access ON public.chat_messages USING (room_id IN (SELECT id FROM public.chat_rooms));

    INSERT INTO public.concessions(id) VALUES ('${a}'), ('${b}');
    INSERT INTO public.profiles(id, concession_id, actif) VALUES ('${alice}', '${a}', true), ('${bruno}', '${a}', true), ('${admin}', '${a}', true), ('${parti}', '${a}', false), ('${chloe}', '${b}', true);
    INSERT INTO public.user_roles VALUES ('${alice}', 'tech'), ('${bruno}', 'tech'), ('${admin}', 'admin'), ('${parti}', 'tech'), ('${chloe}', 'tech');
    INSERT INTO public.chat_rooms(id, concession_id, kind, title, created_by) VALUES
      ('${general}', '${a}', 'direct', '${TITRE_CANAL_GENERAL}', '${alice}'),
      ('${techniciens}', '${a}', 'technicians', 'Chat Techniciens', '${alice}'),
      ('${prive}', '${a}', 'direct', NULL, '${alice}'),
      ('${ailleurs}', '${b}', 'direct', '${TITRE_CANAL_GENERAL}', '${chloe}');
    INSERT INTO public.chat_members(room_id, user_id) VALUES ('${prive}', '${alice}'), ('${prive}', '${bruno}'), ('${prive}', '${parti}');
    INSERT INTO public.chat_messages(room_id, concession_id, sender_id, body) VALUES
      ('${general}', '${a}', '${alice}', 'Bonjour'), ('${techniciens}', '${a}', '${alice}', 'Entre nous'),
      ('${prive}', '${a}', '${alice}', 'Privé'), ('${ailleurs}', '${b}', '${chloe}', 'Autre concession');
  `);
  avant = etatDonnees();
  sql(script);
  sql(script); // réexécutable
}, 30_000);

afterAll(() => {
  if (!dossier) return;
  try {
    if (demarre) executer("pg_ctl", ["-D", join(dossier, "data"), "-w", "stop"]);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});

describe("fix-rls-chat.sql", () => {
  it("ne modifie aucune donnée et remplace les anciennes règles par des règles réservées aux comptes connectés", () => {
    expect(etatDonnees()).toBe(avant);
    const regles = sql("SELECT tablename || ':' || policyname || ':' || cmd || ':' || roles::text FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'chat%' ORDER BY 1;").split("\n");
    expect(regles).toHaveLength(12);
    for (const table of ["chat_rooms", "chat_members", "chat_messages"])
      for (const cmd of ["SELECT", "INSERT", "UPDATE", "DELETE"]) expect(regles).toContain(`${table}:${table}_${cmd.toLowerCase()}:${cmd}:{authenticated}`);
  });

  it("ne laisse aucun droit aux navigateurs et garde ceux du serveur", () => {
    for (const table of ["chat_rooms", "chat_members", "chat_messages"]) {
      for (const role of ["anon", "authenticated"]) expect(sql(`SELECT has_table_privilege('${role}', 'public.${table}', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER');`)).toBe("f");
      for (const droit of ["SELECT", "INSERT", "UPDATE", "DELETE"]) expect(sql(`SELECT has_table_privilege('service_role', 'public.${table}', '${droit}');`)).toBe("t");
    }
    expect(sql("SELECT has_function_privilege('anon', 'public.chat_acces_salon(uuid)', 'EXECUTE');")).toBe("f");
  });

  it("cloisonne les deux concessions", () => {
    expect(salonsVus(chloe)).toEqual([ailleurs]);
    expect(salonsVus(alice)).toEqual([general, techniciens, prive]);
    for (const salon of [general, techniciens, prive]) expect(messagesVus(chloe, salon)).toBe(0);
    expect(messagesVus(alice, ailleurs)).toBe(0);
    expect(ecrire(chloe, general, a)).toThrow(REFUS);
    expect(ecrire(chloe, general, b)).toThrow(REFUS);
    expect(ecrire(alice, ailleurs, a)).toThrow(REFUS);
  });

  it("réserve un message privé à ses membres, même face à un admin de la concession", () => {
    expect(messagesVus(bruno, prive)).toBe(1);
    expect(ecrire(bruno, prive, a)).not.toThrow();
    expect(salonsVus(admin)).toEqual([general]);
    expect(messagesVus(admin, prive)).toBe(0);
    expect(commeCompte(admin, `SELECT count(*) FROM public.chat_members WHERE room_id = '${prive}';`)).toBe("0");
    expect(ecrire(admin, prive, a)).toThrow(REFUS);
    expect(() => commeCompte(admin, `INSERT INTO public.chat_members(room_id, user_id) VALUES ('${prive}', '${admin}');`)).toThrow(REFUS);
  });

  it("ne montre rien à un compte désactivé, même resté membre", () => {
    expect(salonsVus(parti)).toEqual([]);
    expect(messagesVus(parti, prive)).toBe(0);
    expect(ecrire(parti, general, a)).toThrow(REFUS);
  });

  it("n'autorise à écrire, modifier et supprimer que ses propres messages", () => {
    expect(ecrire(bruno, general, a, alice)).toThrow(REFUS);
    expect(lignesTouchees(bruno, `UPDATE public.chat_messages SET body = 'x' WHERE sender_id = '${alice}'`)).toBe(0);
    expect(lignesTouchees(bruno, `DELETE FROM public.chat_messages WHERE sender_id = '${alice}'`)).toBe(0);
    expect(lignesTouchees(alice, `UPDATE public.chat_messages SET body = 'x' WHERE room_id = '${prive}'`)).toBe(1);
    expect(lignesTouchees(alice, `DELETE FROM public.chat_messages WHERE room_id = '${prive}'`)).toBe(1);
  });

  it("laisse ouvrir un message privé avec un collègue, jamais y ajouter un tiers ni un autre compte", () => {
    const nouveau = id(31);
    const creer = `INSERT INTO public.chat_rooms(id, concession_id, kind, created_by) VALUES ('${nouveau}', '${a}', 'direct', '${alice}');`;
    const membres = (...ids: string[]) => `INSERT INTO public.chat_members(room_id, user_id) VALUES ${ids.map((u) => `('${nouveau}', '${u}')`).join(", ")};`;
    expect(commeCompte(alice, `${creer}${membres(alice, bruno)} SELECT count(*) FROM public.chat_members WHERE room_id = '${nouveau}';`)).toBe("2");
    expect(() => commeCompte(alice, `${creer}${membres(alice, bruno, admin)}`)).toThrow(REFUS);
    expect(() => commeCompte(alice, `${creer}${membres(alice, chloe)}`)).toThrow(REFUS);
    expect(() => commeCompte(alice, `INSERT INTO public.chat_members(room_id, user_id) VALUES ('${prive}', '${admin}');`)).toThrow(REFUS);
  });

  it("interdit de créer un faux canal ou de supprimer une conversation où un autre a écrit", () => {
    expect(() => commeCompte(alice, `INSERT INTO public.chat_rooms(concession_id, kind, title, created_by) VALUES ('${a}', 'direct', '${TITRE_CANAL_GENERAL}', '${alice}');`)).toThrow(REFUS);
    expect(() => commeCompte(alice, `INSERT INTO public.chat_rooms(concession_id, kind, created_by) VALUES ('${b}', 'direct', '${alice}');`)).toThrow(REFUS);
    expect(lignesTouchees(alice, `DELETE FROM public.chat_rooms WHERE id = '${general}'`)).toBe(0);
    expect(lignesTouchees(bruno, `DELETE FROM public.chat_rooms WHERE id = '${prive}'`)).toBe(0);
    expect(lignesTouchees(alice, `DELETE FROM public.chat_rooms WHERE id = '${prive}'`)).toBe(1);
    sql(`INSERT INTO public.chat_messages(id, room_id, concession_id, sender_id, body) VALUES ('${id(41)}', '${prive}', '${a}', '${bruno}', 'Réponse');`);
    try {
      expect(lignesTouchees(alice, `DELETE FROM public.chat_rooms WHERE id = '${prive}'`)).toBe(0);
    } finally {
      sql(`DELETE FROM public.chat_messages WHERE id = '${id(41)}';`);
    }
  });
});
