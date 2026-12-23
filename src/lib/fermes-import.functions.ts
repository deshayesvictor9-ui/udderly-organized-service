import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesImport, type AccesImport } from "./catalogue.server";
import { CHAMPS_FERME, LOT_FERMES, type ChampFerme, type FermeConnue, type LigneRefusee } from "./fermes-import-regles";
import { appliquerLotFermes, colonnesFermesPresentes, fermesConnues } from "./fermes-import.server";

const REFUS: Record<Exclude<AccesImport["etat"], "ok">, string> = {
  refuse: "La mise à jour des fermes est réservée aux admins et au secrétariat.",
  "lecture-seule": "Mode Super-Admin : la mise à jour des fermes se fait depuis votre propre concession.",
  indisponible: "Les fermes sont indisponibles pour le moment. Réessayez.",
};

const texte = z.string().max(300).optional();
const valeurs = z.object(Object.fromEntries(CHAMPS_FERME.map((c) => [c.champ, texte])) as Record<ChampFerme, typeof texte>);
const operation = z.object({ ligne: z.number().int().min(1).max(10_000_000), nom: z.string().max(300), fermeId: z.string().uuid().nullable(), valeurs });

export type EtatImportFermes = { ok: true; presentes: ChampFerme[]; fermes: FermeConnue[] } | { ok: false; erreur: string };

/** Fermes de la concession du compte et colonnes facultatives présentes, pour l'aperçu avant validation. */
export const etatImportFermes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatImportFermes> => {
    try {
      const acces = await accesImport(context.supabase, context.userId);
      if (acces.etat !== "ok") return { ok: false, erreur: REFUS[acces.etat] };
      const [presentes, fermes] = await Promise.all([colonnesFermesPresentes(acces.concessionId), fermesConnues(acces.concessionId)]);
      return { ok: true, presentes, fermes };
    } catch {
      return { ok: false, erreur: REFUS.indisponible };
    }
  });

export type LotFermesApplique = { ok: true; misesAJour: number; creees: number; refusees: LigneRefusee[] } | { ok: false; erreur: string };

/** Un lot de mises à jour ou de créations, dans la concession du compte, jamais celle donnée par le navigateur. */
export const appliquerFermes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ operations: z.array(operation).min(1).max(LOT_FERMES) }).parse(d))
  .handler(async ({ data, context }): Promise<LotFermesApplique> => {
    try {
      const acces = await accesImport(context.supabase, context.userId);
      if (acces.etat !== "ok") return { ok: false, erreur: REFUS[acces.etat] };
      const operations = data.operations.map((o) => ({ ...o, valeurs: Object.fromEntries(Object.entries(o.valeurs).filter(([, v]) => v !== undefined)) }));
      return { ok: true, ...(await appliquerLotFermes(acces.concessionId, operations)) };
    } catch {
      return { ok: false, erreur: REFUS.indisponible };
    }
  });
