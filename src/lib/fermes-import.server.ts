// Mise à jour / import des fermes côté serveur, après vérification du rôle (admin, secrétariat, Super-Admin) et de la
// concession visible. Seules les coordonnées sont écrites : robots, interventions, préventifs et notes ne sont jamais touchés.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CHAMPS_FERME, CHAMPS_FERME_FACULTATIFS, CHAMPS_MAJ, nomFermeNormalise, type ChampFerme, type FermeConnue, type LigneRefusee, type OperationFerme, type ValeursFerme } from "./fermes-import-regles";

type Erreur = { message: string; code?: string };
type Reponse = PromiseLike<{ data: unknown; error: Erreur | null }>;
type Filtre = { eq: (c: string, v: string) => Filtre; in: (c: string, v: string[]) => Filtre; order: (c: string) => Filtre; range: (d: number, f: number) => Reponse; limit: (n: number) => Reponse; select: (c: string) => Reponse };
type Table = { select: (c: string) => Filtre; update: (v: Record<string, string>) => Filtre; insert: (v: Record<string, string>) => { select: (c: string) => Reponse } };
/** Les colonnes facultatives ne figurent pas dans les types générés : elles sont ajoutées par l'utilisateur. */
const table = () => (supabaseAdmin as unknown as { from: (t: string) => Table }).from("fermes");
const COLONNE = Object.fromEntries(CHAMPS_FERME.map((c) => [c.champ, c.colonne])) as Record<ChampFerme, string>;

/** Colonnes facultatives réellement présentes dans la table (une lecture vide par colonne). */
export async function colonnesFermesPresentes(concessionId: string): Promise<ChampFerme[]> {
  const essais = await Promise.all(CHAMPS_FERME_FACULTATIFS.map(async (champ) => ({ champ, res: await table().select(COLONNE[champ]).eq("concession_id", concessionId).limit(1) })));
  return essais.filter((e) => !e.res.error).map((e) => e.champ);
}

/** Toutes les fermes de la concession avec leurs coordonnées actuelles, par tranches de 1 000. */
export async function fermesConnues(concessionId: string): Promise<FermeConnue[]> {
  const fermes: FermeConnue[] = [];
  for (let debut = 0; ; debut += 1000) {
    const lu = await table().select("*").eq("concession_id", concessionId).order("name").order("id").range(debut, debut + 999);
    if (lu.error) {
      console.error("import fermes (lecture):", lu.error.message);
      throw new Error("fermes_indisponibles");
    }
    const lignes = lu.data as Record<string, unknown>[];
    for (const l of lignes) {
      const texte = (colonne: string) => (typeof l[colonne] === "string" ? (l[colonne] as string) : "");
      fermes.push({ id: String(l["id"]), ...(Object.fromEntries(CHAMPS_FERME.map((c) => [c.champ, texte(c.colonne)])) as ValeursFerme) });
    }
    if (lignes.length < 1000) return fermes;
  }
}

export type ResultatLotFermes = { misesAJour: number; creees: number; refusees: LigneRefusee[] };

/**
 * Applique un lot. Mise à jour : seulement les coordonnées autorisées, jamais le nom, jamais une valeur vide, et seulement
 * sur une ferme de cette concession. Création : refusée si une ferme du même nom existe déjà (aucun doublon).
 */
export async function appliquerLotFermes(concessionId: string, operations: OperationFerme[]): Promise<ResultatLotFermes> {
  const [presentes, existantes] = await Promise.all([colonnesFermesPresentes(concessionId), fermesConnues(concessionId)]);
  const ids = new Set(existantes.map((f) => f.id));
  const noms = new Set(existantes.map((f) => nomFermeNormalise(f.nom)));
  const bilan: ResultatLotFermes = { misesAJour: 0, creees: 0, refusees: [] };
  const colonnes = (valeurs: Partial<ValeursFerme>, champs: readonly ChampFerme[]) =>
    Object.fromEntries(
      CHAMPS_FERME.filter((c) => champs.includes(c.champ) && (!c.facultatif || presentes.includes(c.champ)))
        .map((c) => [c.colonne, (valeurs[c.champ] ?? "").trim()] as const)
        .filter(([, v]) => v !== ""),
    );
  const refuser = (o: OperationFerme, raison: string) => void bilan.refusees.push({ ligne: o.ligne, nom: o.nom, raison });
  const vues = new Set<string>();
  await Promise.all(
    operations.map(async (o) => {
      if (o.fermeId !== null) {
        if (!ids.has(o.fermeId)) return refuser(o, "Ferme introuvable dans cette concession");
        if (vues.has(o.fermeId)) return refuser(o, "Ferme déjà mise à jour par une autre ligne");
        vues.add(o.fermeId);
        const valeurs = colonnes(o.valeurs, [...CHAMPS_MAJ, "categorie"]);
        if (Object.keys(valeurs).length === 0) return;
        const res = await table().update(valeurs).eq("id", o.fermeId).eq("concession_id", concessionId).select("id");
        if (res.error) {
          console.error("import fermes (mise à jour):", res.error.code, res.error.message);
          return refuser(o, "Mise à jour refusée par la base");
        }
        bilan.misesAJour++;
        return;
      }
      const nom = (o.valeurs.nom ?? "").trim();
      const cle = nomFermeNormalise(nom);
      if (!nom) return refuser(o, "Nom de ferme manquant");
      if (cle && noms.has(cle)) return refuser(o, "Une ferme porte déjà ce nom : reliez la ligne à cette ferme");
      noms.add(cle);
      const res = await table().insert({ ...colonnes(o.valeurs, CHAMPS_FERME.map((c) => c.champ)), name: nom, concession_id: concessionId }).select("id");
      if (res.error) {
        console.error("import fermes (création):", res.error.code, res.error.message);
        return refuser(o, "Création refusée par la base");
      }
      bilan.creees++;
    }),
  );
  bilan.refusees.sort((a, b) => a.ligne - b.ligne);
  return bilan;
}
