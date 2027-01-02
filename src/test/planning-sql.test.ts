// @vitest-environment node
// Script planning-pdf.sql.
// PostgreSQL jetable uniquement ; ce test ne lit aucun secret ni la base de l'application.
import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = readFileSync(".lovable/sql/planning-pdf.sql", "utf8");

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

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TECH_A = "00000000-0000-4000-8000-000000000011";
const FERME_B = "00000000-0000-4000-8000-0000000000f2";
const SEMAINE = "2027-01-04";

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-planning-"));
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
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, concession_id uuid);
    CREATE TABLE public.fermes (id uuid PRIMARY KEY, concession_id uuid);
    INSERT INTO public.concessions VALUES ('${A}'), ('${B}');
    INSERT INTO public.profiles VALUES ('${TECH_A}', '${A}');
    INSERT INTO public.fermes VALUES ('${FERME_B}', '${B}');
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

const importer = (titres: string[], { semaine = SEMAINE, origine = "manuel", recu = "now()", concession = A } = {}) =>
  JSON.parse(commeServeur(`SELECT public.remplacer_planning_semaine('${concession}', '${semaine}', '${JSON.stringify(titres.map((titre) => ({ jour: semaine, heure_debut: "08:00", titre, technicien_id: TECH_A, ferme_id: FERME_B })))}'::jsonb, '[]'::jsonb, 'p.pdf', '${origine}', null, null, ${recu === "now()" ? "now()" : `'${recu}'`})`)) as { ignore: boolean; nb: number };
const titres = (concession = A) => commeServeur(`SELECT string_agg(titre, ',' ORDER BY titre) FROM public.planning_evenements WHERE concession_id = '${concession}'`);

describe("planning PDF : remplacement d'une semaine", () => {
  it("ne remplace que les créneaux importés de cette semaine, jamais les saisies manuelles", () => {
    commeServeur(`INSERT INTO public.planning_evenements (concession_id, source, jour, titre) VALUES ('${A}', 'manuel', '${SEMAINE}', 'Manuel')`);
    importer(["Ancien"]);
    importer(["Suivante"], { semaine: "2027-01-11" });
    importer(["Autre concession"], { concession: B });
    expect(importer(["Corrigé"])).toEqual({ ignore: false, nb: 1 });
    importer(["Corrigé"]); // réimporter ne double rien
    expect(titres()).toBe("Corrigé,Manuel,Suivante");
    expect(titres(B)).toBe("Autre concession");
  });

  it("un e-mail plus ancien arrivé en retard n'écrase pas le planning récent", () => {
    expect(importer(["Périmé"], { origine: "webhook", recu: "2020-01-01T00:00:00Z" })).toEqual({ ignore: true, nb: 0 });
    expect(titres()).toBe("Corrigé,Manuel,Suivante");
  });

  it("ne relie jamais un compte ou une ferme d'une autre concession", () => {
    expect(commeServeur(`SELECT count(*) FILTER (WHERE ferme_id IS NOT NULL) || '/' || count(*) FILTER (WHERE technicien_id IS NOT NULL) FROM public.planning_evenements WHERE concession_id = '${A}'`)).toBe("0/2");
    expect(commeServeur(`SELECT count(technicien_id) FROM public.planning_evenements WHERE concession_id = '${B}'`)).toBe("0");
  });

  it("les navigateurs n'ont aucun accès, et le plafond journalier s'arrête", () => {
    expect(() => sql("SET ROLE authenticated; SELECT * FROM public.planning_evenements")).toThrow(/permission denied/);
    const prise = () => commeServeur(`SELECT public.planning_pdf_consommer('${A}', '${SEMAINE}', 2)`);
    expect([prise(), prise(), prise()]).toEqual(["1", "2", ""]);
  });
});
