// @vitest-environment node
// PostgreSQL jetable uniquement ; ce test ne lit aucun secret ni la base de l'application.
import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let dossier = "";
let demarre = false;
const root = process.getuid?.() === 0;
let postgresBin = "";
const executer = (outil: string, args: string[]) => {
  const chemin = postgresBin ? join(postgresBin, outil) : outil;
  return execFileSync(root ? "runuser" : chemin, root ? ["-u", "nobody", "--", chemin, ...args] : args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
};
const sql = (texte: string) => execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-h", dossier, "-p", "5432", "-U", "postgres", "postgres"], { input: texte, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [concession, autreConcession, moi, paul, lea] = [id(1), id(2), id(11), id(12), id(13)];
const [general, techniciens, prive, doublon, sansMoi, ailleurs] = [id(21), id(22), id(23), id(24), id(25), id(26)];

type Fil = { salon_id: string; type: string; autre_id: string | null; autre_nom: string | null; dernier_corps: string | null; dernier_auteur_nom: string | null; non_lus: number };
const liste = (peutTechniciens: boolean, lus: Record<string, string> = {}) =>
  JSON.parse(sql(`SET ROLE service_role; SELECT coalesce(json_agg(t), '[]') FROM public.chat_liste_conversations('${concession}', '${moi}', ${peutTechniciens}, '${JSON.stringify(lus)}', 'Chat Général') t;`)) as Fil[];

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-chat-"));
  chmodSync(dossier, 0o755);
  if (root) chownSync(dossier, 65534, 65534);
  executer("initdb", ["-D", join(dossier, "data"), "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
  executer("pg_ctl", ["-D", join(dossier, "data"), "-l", join(dossier, "postgres.log"), "-o", `-F -k ${dossier} -c listen_addresses=''`, "-w", "start"]);
  demarre = true;
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text NOT NULL);
    CREATE TABLE public.chat_rooms (id uuid PRIMARY KEY, concession_id uuid NOT NULL, kind text NOT NULL, title text, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.chat_members (room_id uuid NOT NULL, user_id uuid NOT NULL, PRIMARY KEY (room_id, user_id));
    CREATE TABLE public.chat_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL, sender_id uuid NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL);
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;
  `);
  sql(readFileSync(".lovable/sql/messagerie-liste-conversations.sql", "utf8"));
  sql(`
    INSERT INTO profiles VALUES ('${moi}', 'Moi'), ('${paul}', 'Paul'), ('${lea}', 'Léa');
    INSERT INTO chat_rooms VALUES
      ('${general}', '${concession}', 'direct', 'Chat Général', '2026-01-01'),
      ('${techniciens}', '${concession}', 'technicians', 'Chat Techniciens', '2026-01-01'),
      ('${prive}', '${concession}', 'direct', NULL, '2026-01-02'),
      ('${doublon}', '${concession}', 'direct', NULL, '2026-01-03'),
      ('${sansMoi}', '${concession}', 'direct', NULL, '2026-01-04'),
      ('${ailleurs}', '${autreConcession}', 'direct', NULL, '2026-01-05');
    INSERT INTO chat_members VALUES ('${prive}', '${moi}'), ('${prive}', '${paul}'), ('${doublon}', '${moi}'), ('${doublon}', '${paul}'),
      ('${sansMoi}', '${paul}'), ('${sansMoi}', '${lea}'), ('${ailleurs}', '${moi}'), ('${ailleurs}', '${lea}');
    INSERT INTO chat_messages (room_id, sender_id, body, created_at) VALUES ('${prive}', '${paul}', 'Tu peux passer ?', '2026-12-01 08:00:00.123456+00');
    INSERT INTO chat_messages (room_id, sender_id, body, created_at)
      SELECT '${general}', '${paul}', 'info ' || n, timestamptz '2026-12-01 09:00+00' + n * interval '1 minute' FROM generate_series(1, 450) n;
    INSERT INTO chat_messages (room_id, sender_id, body, created_at) VALUES ('${general}', '${moi}', 'Bien reçu', '2026-12-02 09:00+00');
  `);
}, 60_000);

afterAll(() => {
  if (!dossier) return;
  try {
    if (demarre) executer("pg_ctl", ["-D", join(dossier, "data"), "-w", "stop"]);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});

describe("liste des conversations en une requête (PostgreSQL jetable)", () => {
  it("ne rend que les fils accessibles au compte, un seul par interlocuteur", () => {
    expect(liste(false).map((f) => f.salon_id)).toEqual([general, prive]);
    expect(liste(true).map((f) => f.salon_id)).toEqual([general, techniciens, prive]);
  });

  it("donne le dernier message et le compte exact des non lus de chaque fil", () => {
    const [canal, direct] = liste(false, { [general]: "2026-12-01T09:50:00+00:00" });
    expect(canal).toMatchObject({ dernier_corps: "Bien reçu", dernier_auteur_nom: "Moi", non_lus: 400 });
    expect(direct).toMatchObject({ autre_id: paul, autre_nom: "Paul", dernier_corps: "Tu peux passer ?", non_lus: 1 });
  });

  it("un fil lu jusqu'à son dernier message n'a plus de non lus, même à la milliseconde près", () => {
    expect(liste(false, { [prive]: "2026-12-01T08:00:00.123+00:00" })[1]?.non_lus).toBe(0);
  });

  it("n'est pas exécutable depuis un navigateur", () => {
    for (const role of ["anon", "authenticated"]) {
      expect(() => sql(`SET ROLE ${role}; SELECT * FROM public.chat_liste_conversations('${concession}', '${moi}', true, '{}', 'Chat Général');`)).toThrow(/permission denied/);
    }
  });
});
