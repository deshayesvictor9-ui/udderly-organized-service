// @vitest-environment node
// Le client d'administration Supabase (client.server.ts) contourne toutes les règles d'accès :
// il ne doit jamais pouvoir arriver dans le code chargé par le navigateur.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

type Import = { cible: string; dynamique: boolean };

/** Imports qui chargent réellement du code (les `import type` disparaissent à la compilation). */
function imports(nom: string, source: string): Import[] {
  const fichier = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true);
  const trouves: Import[] = [];
  const visiter = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const clause = n.importClause;
      const lies = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : null;
      const seulementDesTypes = clause?.isTypeOnly || (!!lies && !clause?.name && lies.length > 0 && lies.every((e) => e.isTypeOnly));
      if (!seulementDesTypes) trouves.push({ cible: n.moduleSpecifier.text, dynamique: false });
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && !n.isTypeOnly) {
      trouves.push({ cible: n.moduleSpecifier.text, dynamique: false });
    } else if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === "require"))) {
      const [arg] = n.arguments;
      if (arg && ts.isStringLiteralLike(arg)) trouves.push({ cible: arg.text, dynamique: true });
    }
    ts.forEachChild(n, visiter);
  };
  visiter(fichier);
  return trouves;
}

const sansExtension = (cible: string) => cible.replace(/\.(tsx?|js)$/, "");
const estAdmin = (cible: string) => /(^|\/)client\.server$/.test(sansExtension(cible));
const estServeur = (cible: string) => /\.server$/.test(sansExtension(cible));

/** Code qui ne tourne que sur le serveur, en plus des *.server.ts. */
const SERVEUR_SEUL = [/^server\.ts$/, /^routes\/api\//, /^lib\/workflows\//];
// start.ts est partagé, mais son seul import serveur sert dans un `.server()`, retiré du navigateur.
const EXCEPTIONS = new Map([["start.ts", ["./lib/reseau-borne.server"]]]);

/** Raisons de refus pour un fichier de src/ (chemin relatif à src). */
function infractions(chemin: string, source: string): string[] {
  if (/\.server\.tsx?$/.test(chemin)) return [];
  const liste = imports(chemin, source);
  // Une fonction serveur n'importe le client d'administration qu'à l'intérieur de son traitement.
  if (/\.functions\.ts$/.test(chemin)) return liste.filter((i) => estAdmin(i.cible) && !i.dynamique).map((i) => `${chemin} : import statique de ${i.cible}`);
  const admin = liste.filter((i) => estAdmin(i.cible)).map((i) => `${chemin} : importe ${i.cible}`);
  if (SERVEUR_SEUL.some((r) => r.test(chemin))) return admin;
  // Passer par un autre module .server reviendrait au même.
  const indirects = liste.filter((i) => estServeur(i.cible) && !estAdmin(i.cible) && !EXCEPTIONS.get(chemin)?.includes(i.cible)).map((i) => `${chemin} : importe le module serveur ${i.cible}`);
  return [...admin, ...indirects];
}

const racine = join(process.cwd(), "src");
const fichiers = readdirSync(racine, { recursive: true, encoding: "utf8" })
  .map((f) => relative(racine, join(racine, f)).replaceAll("\\", "/"))
  .filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith("test/"));

describe("frontière du client d'administration", () => {
  it("aucun composant ni module du navigateur n'importe client.server, même indirectement", () => {
    expect(fichiers.length).toBeGreaterThan(100);
    expect(fichiers.flatMap((f) => infractions(f, readFileSync(join(racine, f), "utf8")))).toEqual([]);
  });

  it("repère les imports interdits et laisse passer les imports permis", () => {
    const admin = 'import { supabaseAdmin } from "@/integrations/supabase/client.server";';
    expect(infractions("components/x.tsx", admin)).toHaveLength(1);
    expect(infractions("lib/x.ts", 'export * from "../integrations/supabase/client.server";')).toHaveLength(1);
    expect(infractions("routes/x.tsx", 'const m = await import("@/integrations/supabase/client.server");')).toHaveLength(1);
    expect(infractions("components/x.tsx", 'import { envoyerPush } from "@/lib/push.server";')).toHaveLength(1);
    expect(infractions("lib/x.functions.ts", admin)).toHaveLength(1);
    expect(infractions("lib/x.functions.ts", 'const m = await import("@/integrations/supabase/client.server");')).toEqual([]);
    expect(infractions("lib/x.server.ts", admin)).toEqual([]);
    expect(infractions("components/x.tsx", 'import type { DernierImport } from "@/lib/planning.server";')).toEqual([]);
  });
});
