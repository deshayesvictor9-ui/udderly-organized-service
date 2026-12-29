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
const sql = (texte: string) => execFileSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-h", dossier, "-p", "5432", "-U", "postgres", "postgres"], { input: texte, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [concession, tech, conseiller, secretaire, superAdmin, chef] = [id(1), id(11), id(12), id(13), id(14), id(15)];
/** Une requête jouée comme un compte connecté de l'application, sans rien garder. */
const comme = (qui: string, texte: string) => sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${qui}',true) \\gset\nSET LOCAL ROLE authenticated; ${texte}; ROLLBACK;`);
const conseil = `INSERT INTO interventions(tech_id,tech_name,date,type) VALUES (auth.uid(),'x','2026-12-29','conseil_performance')`;

beforeAll(() => {
  try {
    postgresBin = dirname(execFileSync("nix", ["shell", "nixpkgs#postgresql", "-c", "which", "initdb"], { encoding: "utf8" }).trim());
  } catch {
    /* Installation système complète hors sandbox. */
  }
  dossier = mkdtempSync(join(tmpdir(), "laits-six-"));
  chmodSync(dossier, 0o755);
  if (root) chownSync(dossier, 65534, 65534);
  executer("initdb", ["-D", join(dossier, "data"), "-U", "postgres", "-A", "trust", "--no-locale"]);
  executer("pg_ctl", ["-D", join(dossier, "data"), "-l", join(dossier, "postgres.log"), "-o", `-F -k ${dossier} -c listen_addresses=''`, "-w", "start"]);
  demarre = true;
  sql(readFileSync("src/test/sql/priorites-fixture.sql", "utf8"));
  // Ce que la base réelle possède déjà et que le script complète.
  sql(`ALTER TABLE profiles ADD COLUMN actif boolean NOT NULL DEFAULT true;
    ALTER TABLE interventions ADD CONSTRAINT interventions_type_check CHECK (type IN ('depannage','preventif'));
    ALTER TABLE interventions ADD UNIQUE (id, concession_id);
    CREATE TABLE ia_messages(id uuid PRIMARY KEY);
    CREATE FUNCTION compte_actif() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND actif)$$;
    CREATE FUNCTION proteger_profil() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
    CREATE FUNCTION proteger_concession() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
    CREATE TRIGGER proteger_profil BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION proteger_profil();
    CREATE TRIGGER proteger_concession BEFORE UPDATE ON concessions FOR EACH ROW EXECUTE FUNCTION proteger_concession();
    INSERT INTO concessions(id,name) VALUES('${concession}','Ancienne');
    INSERT INTO profiles(id,concession_id,full_name) VALUES('${tech}','${concession}','Tech'),('${conseiller}','${concession}','Dorian'),('${secretaire}','${concession}','Sec'),('${superAdmin}','${concession}','Super'),('${chef}','${concession}','Chef');
    INSERT INTO user_roles VALUES('${tech}','tech'),('${conseiller}','tech'),('${secretaire}','secretaire'),('${superAdmin}','admin'),('${chef}','admin');
    INSERT INTO super_admins(user_id) VALUES('${superAdmin}');`);
  const script = readFileSync(".lovable/sql/six-ameliorations.sql", "utf8");
  sql(script);
  sql(script); // réexécutable
  sql(`UPDATE user_roles SET role='conseiller_performance' WHERE user_id='${conseiller}'`);
}, 30_000);
afterAll(() => {
  if (!dossier) return;
  try {
    if (demarre) executer("pg_ctl", ["-D", join(dossier, "data"), "-w", "stop"]);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});

describe("script SQL « six-ameliorations » en PostgreSQL jetable", () => {
  it("les concessions existantes restent actives ; une nouvelle attend et n'ouvre aucune donnée avant acceptation", () => {
    expect(sql(`SELECT statut FROM concessions WHERE id='${concession}'`)).toBe("active");
    sql(`INSERT INTO concessions(id,name) VALUES('${id(2)}','Nouvelle'); INSERT INTO profiles(id,concession_id,full_name) VALUES('${id(21)}','${id(2)}','Nouveau'); INSERT INTO user_roles VALUES('${id(21)}','admin');`);
    expect(comme(id(21), `SELECT coalesce(current_concession_id()::text,'fermée') || ' ' || (etat_acces()->>'concession_statut')`)).toBe("fermée en_attente");
    expect(() => comme(id(21), `UPDATE concessions SET statut='active' WHERE id='${id(2)}'`)).toThrow(/réservées au Super-Admin/);
    sql(`UPDATE concessions SET statut='active' WHERE id='${id(2)}'`);
    expect(comme(id(21), `SELECT current_concession_id()`)).toBe(id(2));
  });

  it("seul un compte autorisé crée un conseil, même par un appel direct", () => {
    expect(() => comme(conseiller, conseil)).not.toThrow();
    expect(() => comme(tech, conseil)).toThrow(/CONSEIL_NON_AUTORISE/);
    expect(() => comme(secretaire, conseil)).toThrow(/CONSEIL_NON_AUTORISE/);
  });

  it("verrou Super-Admin : ni l'intéressé ni un admin ne change ces droits, et le refus du Super-Admin s'applique", () => {
    for (const qui of [tech, chef]) expect(() => comme(qui, `UPDATE profiles SET peut_creer_conseil=true WHERE id='${tech}'`)).toThrow(/réservés au Super-Admin/);
    expect(() => comme(superAdmin, `UPDATE profiles SET peut_creer_conseil=false WHERE id='${conseiller}'`)).not.toThrow();
    sql(`UPDATE profiles SET peut_creer_conseil=false WHERE id='${conseiller}'`);
    expect(() => comme(conseiller, conseil)).toThrow(/CONSEIL_NON_AUTORISE/);
    sql(`UPDATE profiles SET peut_creer_conseil=NULL WHERE id='${conseiller}'`);
  });

  it("un changement de rôle reprend les droits par défaut au lieu de garder une autorisation accordée à la main", () => {
    sql(`UPDATE profiles SET peut_creer_conseil=true WHERE id='${secretaire}'; UPDATE user_roles SET role='tech' WHERE user_id='${secretaire}';`);
    expect(sql(`SELECT coalesce(peut_creer_conseil::text,'défaut') FROM profiles WHERE id='${secretaire}'`)).toBe("défaut");
    sql(`UPDATE user_roles SET role='secretaire' WHERE user_id='${secretaire}'`);
  });

  it("le journal du relais et les avis ne s'écrivent pas depuis l'application", () => {
    expect(() => comme(tech, `SELECT * FROM on_call_relay_journal`)).toThrow(/permission denied/);
    expect(() => comme(tech, `INSERT INTO ia_votes(user_id,concession_id,vote) VALUES(auth.uid(),'${concession}',1)`)).toThrow(/permission denied/);
  });
});
