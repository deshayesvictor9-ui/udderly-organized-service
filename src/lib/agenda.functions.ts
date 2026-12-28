import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CYCLE_MAX, estLundi, lundiDe, NOM_MAX } from "./agenda-regles";
import { accesAgenda, attribuerJour, BaseAgendaAbsente, enregistrerRoulement, lireAgenda, remplacerSemaine, type AccesAgenda, type ContenuAgenda } from "./agenda.server";
import { accesAFaire } from "./a-faire.server";
import { alobeesConfigure, lirePlanningAlobees, type PlanningAlobees } from "./alobees.server";
import { jourParis, rangDuJour } from "./relais-regles";
import { prevenirRelais } from "./relais.server";

export type EtatAgenda =
  | ({ etat: "ok"; ecriture: boolean; gestion: boolean; /** La clé Alobees est enregistrée côté serveur (jamais transmise). */ alobees: boolean } & ContenuAgenda)
  /** Les tables du planning d'astreinte ne sont pas encore créées dans la base. */
  | { etat: "base-absente"; gestion: boolean; alobees: boolean }
  | { etat: "indisponible" };
export type ResultatAgenda = { ok: true } | { ok: false; erreur: string };

const INDISPONIBLE = "L'agenda est indisponible pour le moment. Réessayez.";
const BASE_ABSENTE = "Le planning d'astreinte n'est pas encore activé dans la base.";
const LECTURE_SEULE = "Mode Super-Admin : le planning se modifie depuis un compte de la concession.";
const RESERVE = "Réservé aux administrateurs et au secrétariat.";

const lundi = z.string().refine(estLundi, "La date doit être un lundi.");
const personne = z.object({ id: z.string().uuid().nullable(), nom: z.string().trim().min(1).max(NOM_MAX) });
const equipe = z.array(personne).min(1).max(2);

export const chargerAgenda = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatAgenda> => {
    let acces: AccesAgenda | null = null;
    try {
      acces = await accesAgenda(context.supabase, context.userId);
      if (!acces) return { etat: "indisponible" };
      return { etat: "ok", ecriture: acces.ecriture, gestion: acces.gestion, alobees: alobeesConfigure(), ...(await lireAgenda(acces)) };
    } catch (e) {
      if (e instanceof BaseAgendaAbsente && acces) return { etat: "base-absente", gestion: acces.gestion, alobees: alobeesConfigure() };
      return { etat: "indisponible" };
    }
  });

/** Interventions planifiées de la semaine, lues chez Alobees par le serveur ; sans clé : « non configurée ». */
export const chargerPlanningAlobees = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ semaine: lundi }).parse(d))
  .handler(async ({ data, context }): Promise<PlanningAlobees> => {
    try {
      if (!(await accesAFaire(context.supabase))) return { etat: "erreur" };
      const fin = new Date(`${data.semaine}T00:00:00Z`);
      fin.setUTCDate(fin.getUTCDate() + 6);
      return await lirePlanningAlobees({ debut: data.semaine, fin: fin.toISOString().slice(0, 10) });
    } catch (e) {
      console.error("planning Alobees:", e instanceof Error ? e.message : e);
      return { etat: "erreur" };
    }
  });

async function ecrire(context: { supabase: Parameters<typeof accesAgenda>[0]; userId: string }, gestion: boolean, action: (acces: AccesAgenda) => Promise<boolean | void>, refus: string): Promise<ResultatAgenda> {
  try {
    const acces = await accesAgenda(context.supabase, context.userId);
    if (!acces) return { ok: false, erreur: INDISPONIBLE };
    if (!acces.ecriture) return { ok: false, erreur: LECTURE_SEULE };
    if (gestion && !acces.gestion) return { ok: false, erreur: RESERVE };
    if ((await action(acces)) === false) return { ok: false, erreur: refus };
    return { ok: true };
  } catch (e) {
    return { ok: false, erreur: e instanceof BaseAgendaAbsente ? BASE_ABSENTE : INDISPONIBLE };
  }
}

/**
 * Quand la garde d'aujourd'hui vient de changer, le téléphone relais d'astreinte est prévenu (s'il est réglé).
 * L'enregistrement est déjà fait : un téléphone qui ne répond pas ne le fait jamais échouer.
 */
async function apresChangement(acces: AccesAgenda, fait: boolean | void, concerne: (aujourdhui: string) => boolean): Promise<boolean | void> {
  if (fait !== false && concerne(jourParis())) await prevenirRelais(acces.concessionId);
  return fait;
}

/** Roulement cyclique de la concession : administrateurs et secrétariat seulement. */
export const definirRoulement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ reference: lundi, creneaux: z.array(equipe).min(1).max(CYCLE_MAX), aPartirDe: lundi.refine((j) => Date.parse(j) - Date.now() < 750 * 86_400_000, "Date trop éloignée.").nullable().default(null) }).parse(d))
  .handler(({ data, context }) => ecrire(context, true, (acces) => enregistrerRoulement(acces, data.reference, data.creneaux, data.aPartirDe).then((r) => apresChangement(acces, r, () => true)), INDISPONIBLE));

/** Remplacement exceptionnel de l'équipe d'une semaine (`techs` null : retour au roulement), sans décaler le cycle. */
export const remplacerSemaineAstreinte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ semaine: lundi, techs: equipe.nullable() }).parse(d))
  .handler(({ data, context }) => ecrire(context, true, (acces) => remplacerSemaine(acces, data.semaine, data.techs).then((r) => apresChangement(acces, r, (jour) => lundiDe(jour) === data.semaine)), INDISPONIBLE));

/** Garde d'un jour en binôme : Technicien 1, Technicien 2 ou « À définir » (null). */
export const attribuerJourAstreinte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ semaine: lundi, jour: z.number().int().min(0).max(6), garde: z.union([z.literal(1), z.literal(2), z.null()]) }).parse(d))
  .handler(({ data, context }) =>
    ecrire(context, false, (acces) => attribuerJour(acces, data.semaine, data.jour, data.garde).then((r) => apresChangement(acces, r, (jour) => lundiDe(jour) === data.semaine && rangDuJour(jour) === data.jour)), "Seuls les deux techniciens de cette semaine et l'administration peuvent régler les jours de garde."),
  );
