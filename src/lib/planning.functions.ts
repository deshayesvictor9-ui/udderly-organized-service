import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAgenda } from "./agenda.server";
import { estLundi } from "./agenda-regles";
import { BasePlanningAbsente, enregistrerCreneauManuel, importerPlanning, lirePlanning, supprimerCreneauManuel, type PlanningSemaine, type ResultatCreneau, type ResultatImport } from "./planning.server";
import { PDF_MAX_OCTETS } from "./planning-regles";

export type EtatPlanning = ({ etat: "ok" } & PlanningSemaine) | { etat: "base-absente" } | { etat: "indisponible" };

/** Créneaux et bandeaux importés d'une semaine : toute l'équipe de la concession visible. */
export const chargerPlanningImporte = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ semaine: z.string().refine(estLundi, "La date doit être un lundi.") }).parse(d))
  .handler(async ({ data, context }): Promise<EtatPlanning> => {
    try {
      const acces = await accesAgenda(context.supabase, context.userId);
      if (!acces) return { etat: "indisponible" };
      return { etat: "ok", ...(await lirePlanning(acces.concessionId, data.semaine)) };
    } catch (e) {
      return { etat: e instanceof BasePlanningAbsente ? "base-absente" : "indisponible" };
    }
  });

/** Bouton « Importer un planning PDF » : administrateurs et secrétariat, jamais en consultation Super-Admin. */
export const importerPlanningPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fichier: z.string().trim().min(1).max(300), pdfBase64: z.string().min(1).max(Math.ceil(PDF_MAX_OCTETS / 3) * 4 + 100) }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatImport> => {
    const acces = await accesAgenda(context.supabase, context.userId);
    if (!acces) return { ok: false, statut: 403, erreur: "Accès à l'agenda indisponible." };
    if (!acces.ecriture) return { ok: false, statut: 403, erreur: "Mode Super-Admin : le planning s'importe depuis un compte de la concession." };
    if (!acces.gestion) return { ok: false, statut: 403, erreur: "Réservé aux administrateurs et au secrétariat." };
    return importerPlanning({ concessionId: acces.concessionId, fichier: data.fichier, pdfBase64: data.pdfBase64, origine: "manuel" });
  });

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();
const CRENEAU = z.object({
  id: z.string().uuid().optional(),
  jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  heureDebut: heure,
  heureFin: heure,
  technicienId: z.string().uuid(),
  titre: z.string().trim().min(1).max(200),
  fermeId: z.string().uuid().nullable(),
});

const ERREUR_CRENEAU = "Créneau non enregistré. Vérifiez le réseau et réessayez.";

async function surMonAgenda(context: { supabase: Parameters<typeof accesAgenda>[0]; userId: string }, action: (compte: NonNullable<Awaited<ReturnType<typeof accesAgenda>>>) => Promise<ResultatCreneau>): Promise<ResultatCreneau> {
  try {
    const acces = await accesAgenda(context.supabase, context.userId);
    if (!acces) return { ok: false, erreur: "Accès à l'agenda indisponible." };
    if (!acces.ecriture) return { ok: false, erreur: "Mode Super-Admin : consultation seule." };
    return await action(acces);
  } catch (e) {
    return { ok: false, erreur: e instanceof BasePlanningAbsente ? "Créneaux pas encore activés : lancez le script planning-pdf.sql dans Supabase." : ERREUR_CRENEAU };
  }
}

/** Bouton « + » : créneau saisi à la main, ajouté ou modifié. */
export const enregistrerCreneau = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CRENEAU.parse(d))
  .handler(({ data, context }) => surMonAgenda(context, (compte) => enregistrerCreneauManuel(compte, data)));

export const supprimerCreneau = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => surMonAgenda(context, (compte) => supprimerCreneauManuel(compte, data.id)));
