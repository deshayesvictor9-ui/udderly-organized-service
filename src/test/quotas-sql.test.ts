// @vitest-environment node
// PostgreSQL jetable uniquement ; ce test ne lit aucun secret ni la base de l'application.
import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = readFileSync(".lovable/sql/quotas-dictee-mail.sql", "utf8");

let dossier = "";
let demarre = false;
const root = process.getuid?.() === 0;
let postgresBin = "";
const executer = (outil: string, args: string[]) => {
  const chemin = postgresBin ? join(postgresBin, outil) : outil;
  return execFileSync(root ? "runuser" : chemin, root ? ["-u", "nobody", "--", chemin, ...args] : args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
};
const sql = (texte: string) => execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-h", dossier, "-p", "5432", "-U", "postgres", "postgres"], { input: texte, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const commeServeur = (requete: string) => sql(`SET ROLE service_role; ${requete}`);

const concession = "00000000-0000-4000-8000-000000000001";
const technicien = "00000000-0000-4000-8000-000000000011";

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-quotas-"));
  chmodSync(dossier, 0o755);
  if (root) chownSync(dossier, 65534, 65534);
  executer("initdb", ["-D", join(dossier, "data"), "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
  executer("pg_ctl", ["-D", join(dossier, "data"), "-l", join(dossier, "postgres.log"), "-o", `-F -k ${dossier} -c listen_addresses=''`, "-w", "start"]);
  demarre = true;
  // Droits par défaut de Supabase : sans retrait explicite, les navigateurs auraient accès.
  sql(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    CREATE TABLE public.concessions (id uuid PRIMARY KEY);
    CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    CREATE TABLE public.push_subscriptions (user_id uuid);
    ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY push_subscriptions_manage_own ON public.push_subscriptions FOR ALL TO authenticated USING (true);
    CREATE POLICY push_subscriptions_select_concession ON public.push_subscriptions FOR SELECT TO authenticated USING (true);
    INSERT INTO public.concessions VALUES ('${concession}');
    INSERT INTO public.profiles VALUES ('${technicien}');
    INSERT INTO public.push_subscriptions VALUES ('${technicien}');
  `);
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

describe("quotas-dictee-mail.sql", () => {
  it.each([
    ["dictee_consommer_appel", "dictee_rendre_appel", technicien],
    ["mail_rapport_consommer", "mail_rapport_rendre", concession],
  ])("%s s'arrête à la limite, rend une unité et repart à zéro le lendemain", (consommer, rendre, qui) => {
    const prendre = (jour = "2026-12-29", limite = 2) => commeServeur(`SELECT public.${consommer}('${qui}', '${jour}', ${limite});`);
    expect([prendre(), prendre(), prendre()]).toEqual(["1", "2", ""]);
    commeServeur(`SELECT public.${rendre}('${qui}', '2026-12-29');`);
    expect([prendre(), prendre()]).toEqual(["2", ""]);
    expect(prendre("2026-12-30")).toBe("1");
    expect(prendre("2026-12-31", 0)).toBe("");
  });

  it.each(["anon", "authenticated"])("ferme les compteurs et les abonnements à %s", (role) => {
    for (const table of ["dictee_usage", "mail_rapport_usage", "push_subscriptions"])
      expect(() => sql(`SET ROLE ${role}; SELECT * FROM public.${table};`)).toThrow(/permission denied/);
    expect(() => sql(`SET ROLE ${role}; SELECT public.dictee_consommer_appel('${technicien}', '2026-12-29', 40);`)).toThrow(/permission denied/);
    expect(() => sql(`SET ROLE ${role}; SELECT public.mail_rapport_rendre('${concession}', '2026-12-29');`)).toThrow(/permission denied/);
  });

  it("garde les abonnements pour le serveur et retire les anciennes règles", () => {
    expect(commeServeur("SELECT count(*) FROM public.push_subscriptions;")).toBe("1");
    expect(sql("SELECT count(*) FROM pg_policies WHERE tablename = 'push_subscriptions';")).toBe("0");
  });
});
