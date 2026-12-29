// @vitest-environment node
// Script « durcissement-final » sur une base PostgreSQL jetable : aucun secret, aucune donnée réelle.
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
const sql = (texte: string) => execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-h", dossier, "-p", "5432", "-U", "postgres", "postgres"], { input: texte, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ici, ailleurs] = [id(1), id(2)];
const [tech, voisin] = [id(11), id(12)];
const ferme = id(21);
const SIMPLES = ["compressor_service_checks", "on_call_notes", "on_call_note_items", "optitraite_checks", "parts_to_return"];
const PERSONNELLES = ["push_subscriptions", "technician_pending_orders", "technician_van_stock"];
const commeTech = (requete: string) => sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${tech}',true); SET LOCAL ROLE authenticated; ${requete} ROLLBACK;`).split("\n").at(-1);

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-durci-"));
  chmodSync(dossier, 0o755);
  if (root) chownSync(dossier, 65534, 65534);
  executer("initdb", ["-D", join(dossier, "data"), "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
  executer("pg_ctl", ["-D", join(dossier, "data"), "-l", join(dossier, "postgres.log"), "-o", `-F -k ${dossier} -c listen_addresses=''`, "-w", "start"]);
  demarre = true;
  sql(readFileSync("src/test/sql/priorites-fixture.sql", "utf8"));
  sql(readFileSync(".lovable/sql/corrections-critiques-v3.sql", "utf8"));
  // Les huit tables avec leurs règles d'avant le durcissement (ouvertes à « public »), et le dossier des photos.
  sql(`CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY, allowed_mime_types text[]);
    INSERT INTO storage.buckets VALUES ('intervention-photos', '{image/jpeg}');
    DROP TABLE public.push_subscriptions;
    ${SIMPLES.map((t) => `CREATE TABLE public.${t}(id uuid DEFAULT gen_random_uuid(), concession_id uuid, note_id uuid);`).join("\n")}
    ${PERSONNELLES.map((t) => `CREATE TABLE public.${t}(id uuid DEFAULT gen_random_uuid(), concession_id uuid, user_id uuid);`).join("\n")}
    ${[...SIMPLES, ...PERSONNELLES].map((t) => `ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY; GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, MAINTAIN ON public.${t} TO anon, authenticated;`).join("\n")}
    CREATE POLICY compressor_checks_concession ON public.compressor_service_checks TO public USING (concession_id IN (SELECT concession_id FROM profiles WHERE id = auth.uid()));
    ${SIMPLES.map((t) => `INSERT INTO public.${t}(concession_id) VALUES ('${ici}'), ('${ailleurs}');`).join("\n")}
    ${PERSONNELLES.map((t) => `INSERT INTO public.${t}(concession_id, user_id) VALUES ('${ici}', '${tech}'), ('${ailleurs}', '${tech}'), ('${ailleurs}', '${voisin}');`).join("\n")}
    INSERT INTO concessions(id, name) VALUES ('${ici}', 'Ici'), ('${ailleurs}', 'Ailleurs');
    INSERT INTO profiles(id, concession_id, full_name) VALUES ('${tech}', '${ici}', 'Tech'), ('${voisin}', '${ailleurs}', 'Voisin');
    INSERT INTO user_roles VALUES ('${tech}', 'tech');
    INSERT INTO fermes VALUES ('${ferme}', '${ici}', 'GAEC des Prés');`);
  // Réexécutable : lancé deux fois.
  sql(readFileSync(".lovable/sql/durcissement-final.sql", "utf8"));
  sql(readFileSync(".lovable/sql/durcissement-final.sql", "utf8"));
}, 60_000);

afterAll(() => {
  if (dossier) {
    try {
      if (demarre) executer("pg_ctl", ["-D", join(dossier, "data"), "-w", "stop"]);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  }
});

describe("durcissement final de la base", () => {
  it("ne laisse voir que les lignes de sa propre concession sur les huit tables", () => {
    for (const t of [...SIMPLES, ...PERSONNELLES]) expect([t, commeTech(`SELECT count(*) FROM public.${t};`)]).toEqual([t, "1"]);
    expect(sql(`SELECT count(*) FROM pg_policies WHERE tablename = ANY('{${[...SIMPLES, ...PERSONNELLES].join(",")}}') AND policyname <> 'Compte actif requis' AND roles <> '{authenticated}';`)).toBe("0");
  });

  it("ne laisse rien voir à un compte désactivé", () => {
    expect(sql(`BEGIN; UPDATE profiles SET actif = false WHERE id = '${tech}'; SELECT set_config('request.jwt.claim.sub','${tech}',true); SET LOCAL ROLE authenticated; SELECT count(*) FROM public.parts_to_return; ROLLBACK;`).split("\n").at(-1)).toBe("0");
  });

  it("retire REFERENCES, TRIGGER et MAINTAIN aux navigateurs", () => {
    expect(sql(`SELECT count(*) FROM pg_class c, unnest(ARRAY['anon','authenticated']) r WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND (has_table_privilege(r, c.oid, 'REFERENCES') OR has_table_privilege(r, c.oid, 'TRIGGER') OR has_table_privilege(r, c.oid, 'MAINTAIN'));`)).toBe("0");
  });

  it("nomme la ferme d'une intervention « Autre équipement », à la création puis à la correction des horaires", () => {
    const entree = `'[{"entry_date":"2026-12-29","start_time":"19:00","end_time":"20:00","duration_minutes":60,"period_type":"soir"}]'`;
    const creation = `public.creer_intervention_astreinte('${id(41)}', NULL, '2026-12-29', 'depannage', 'Tech', 60, 'Panne', '', '', '[]', NULL, '{}', '', true, '19:00', '20:00', ${entree}, '')`;
    sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${tech}',true); SET LOCAL ROLE authenticated; SELECT ${creation}; COMMIT;`);
    // La ferme est rattachée après coup par l'application.
    sql(`UPDATE interventions SET ferme_id = '${ferme}' WHERE request_id = '${id(41)}';`);
    expect(sql(`SELECT ferme_name FROM on_call_entries;`)).toBe("GAEC des Prés");
    sql(`SELECT public.corriger_horaires_intervention('${tech}', (SELECT id FROM interventions WHERE request_id = '${id(41)}'), true, '19:00', '21:00', '', ${entree});`);
    expect(sql(`SELECT ferme_name FROM on_call_entries;`)).toBe("GAEC des Prés");
  });

  it("ajoute les index et autorise les photos PNG et WebP", () => {
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE indexname IN ('interventions_non_codial_concession_date_idx', 'on_call_note_items_note_idx');`)).toBe("2");
    expect(sql(`SELECT allowed_mime_types FROM storage.buckets;`)).toBe("{image/jpeg,image/png,image/webp}");
  });
});
