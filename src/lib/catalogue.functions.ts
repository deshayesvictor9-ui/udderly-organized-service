import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CHAMPS_FACULTATIFS, LOT_IMPORT, type ChampFacultatif, type LigneIgnoree } from "./catalogue-regles";
import { accesImport, colonnesPresentes, ecrireLot, type AccesImport } from "./catalogue.server";

const REFUS: Record<Exclude<AccesImport["etat"], "ok">, string> = {
  refuse: "L'import du catalogue est réservé aux admins et au secrétariat.",
  "lecture-seule": "Mode Super-Admin : l'import se fait depuis votre propre concession.",
  indisponible: "Le catalogue est indisponible pour le moment. Réessayez.",
};

const champ = z.enum(CHAMPS_FACULTATIFS.map((c) => c.champ) as [ChampFacultatif, ...ChampFacultatif[]]);
const texte = z.string().max(300).nullable().optional();
const nombre = z.number().finite().nullable().optional();
const article = z.object({
  ligne: z.number().int().min(1).max(10_000_000),
  codeBarres: z.string().trim().min(1).max(200),
  reference: z.string().trim().min(1).max(200),
  designation: z.string().trim().max(300),
  fournisseur: texte,
  marque: texte,
  prix_ht: nombre,
  prix_ttc: nombre,
  stock: nombre,
  famille: texte,
  sous_famille: texte,
});

export type ColonnesCatalogue = { ok: true; presentes: ChampFacultatif[] } | { ok: false; erreur: string };

/** Colonnes facultatives déjà présentes dans la table catalogue (pour l'aperçu et le script SQL proposé). */
export const colonnesCatalogue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ColonnesCatalogue> => {
    try {
      const acces = await accesImport(context.supabase, context.userId);
      if (acces.etat !== "ok") return { ok: false, erreur: REFUS[acces.etat] };
      return { ok: true, presentes: await colonnesPresentes(acces.concessionId) };
    } catch {
      return { ok: false, erreur: REFUS.indisponible };
    }
  });

export type LotImporte = { ok: true; crees: number; misAJour: number; erreurs: LigneIgnoree[] } | { ok: false; erreur: string };

/** Un lot d'articles (200 au plus) écrit dans le catalogue de la concession du compte, jamais celle donnée par le navigateur. */
export const importerLotArticles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ articles: z.array(article).min(1).max(LOT_IMPORT), champs: z.array(champ).max(CHAMPS_FACULTATIFS.length) }).parse(d))
  .handler(async ({ data, context }): Promise<LotImporte> => {
    try {
      const acces = await accesImport(context.supabase, context.userId);
      if (acces.etat !== "ok") return { ok: false, erreur: REFUS[acces.etat] };
      return { ok: true, ...(await ecrireLot(acces.concessionId, data.articles, [...new Set(data.champs)])) };
    } catch {
      return { ok: false, erreur: REFUS.indisponible };
    }
  });
