import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire } from "./a-faire.server";
import { webhookValide, type AlerteRelais } from "./relais-regles";
import { alertesEnCours, lireJournal, lireReglageAlerte, reglerDelaiAlerte, superviser, testerRelais, type AlerteConcession, type LigneJournal, type ResultatTest } from "./relais-supervision.server";
import { appelsDuJour, BaseRelaisAbsente, canalRelais, declencherRelais, lireRelais, prevenirRelais, reglerWebhook, reglerReleve, releveDe, jetonConcession, signalerTransfert, transfererAppels, type AppelsDuJour } from "./relais.server";

/** L'adresse du téléphone relais n'est jamais renvoyée au navigateur : seulement « réglé » ou non. */
export type EtatRelais =
  | {
      etat: "ok";
      configure: boolean;
      nom: string | null;
      numero: string | null;
      releve: string;
      connexionRelais: { token: string; concessionId: string } | null;
      confirmation: string | null;
      ecriture: boolean;
      admin: boolean;
      /** Qui a les appels aujourd'hui ; null si le planning n'a pas pu être lu. */
      appels: AppelsDuJour | null;
      /** Faux tant que le transfert manuel n'est pas activé dans la base. */
      transfertPossible: boolean;
      /** Compte connecté, pour « Prendre les appels moi-même ». */
      moi: string;
      /** Canal temps réel (sans contenu) qui annonce un changement à toute l'équipe ; "" si indisponible. */
      canal: string;
      /** Alerte « Relais non confirmé » ou téléphone silencieux ; null : rien à signaler. */
      alerte?: AlerteRelais | null;
      /** Minutes après la relève avant l'alerte. */
      delaiAlerte?: number;
    }
  | { etat: "base-absente"; admin: boolean }
  | { etat: "indisponible" };
export type ResultatRelais = { ok: true } | { ok: false; erreur: string };

type Contexte = { supabase: Parameters<typeof accesAFaire>[0]; userId: string };

/** Concession visible, mode lecture seule du Super-Admin, et droit d'administration (admin ou Super-Admin). */
async function accesRelais({ supabase, userId }: Contexte) {
  const [acces, admin, superAdmin] = await Promise.all([accesAFaire(supabase), supabase.rpc("has_role", { _user_id: userId, _role: "admin" }), supabase.rpc("is_super_admin")]);
  return acces ? { ...acces, admin: acces.ecriture && (admin.data === true || superAdmin.data === true) } : null;
}

export const chargerRelais = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatRelais> => {
    let admin = false;
    try {
      const acces = await accesRelais(context);
      if (!acces) return { etat: "indisponible" };
      admin = acces.admin;
      const relais = await lireRelais(acces.concessionId);
      const [appels, canal, supervision, reglage] = await Promise.all([appelsDuJour(acces.concessionId, relais).catch(() => null), canalRelais(acces.concessionId).catch(() => ""), superviser(acces.concessionId).catch(() => null), lireReglageAlerte(acces.concessionId).catch(() => null)]);
      return { etat: "ok", numero: relais.numero, releve: await releveDe(acces.concessionId), connexionRelais: acces.admin ? { token: await jetonConcession(acces.concessionId), concessionId: acces.concessionId } : null, configure: relais.webhook !== null, nom: relais.nom, confirmation: relais.confirmation, ecriture: acces.ecriture, admin, appels, transfertPossible: relais.transfertPossible, moi: context.userId, canal, alerte: supervision?.alerte ?? null, ...(reglage ? { delaiAlerte: reglage.delaiMin } : {}) };
    } catch (e) {
      return e instanceof BaseRelaisAbsente ? { etat: "base-absente", admin } : { etat: "indisponible" };
    }
  });

/** Adresse Webhook MacroDroid du téléphone relais (null : la retirer). Administrateurs seulement. */
export const reglerRelais = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ url: z.string().trim().max(500).nullable().optional(), releve: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/).optional(), delaiAlerte: z.number().int().min(15).max(720).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatRelais> => {
    try {
      const acces = await accesRelais(context);
      if (!acces?.admin) return { ok: false, erreur: "Seul un administrateur peut régler le téléphone relais." };
      const url = data.url || null;
      if (url && !webhookValide(url)) return { ok: false, erreur: "Collez l'adresse Webhook donnée par MacroDroid (elle commence par https://trigger.macrodroid.com/)." };
      if (data.releve) await reglerReleve(acces.concessionId, data.releve);
      if (data.delaiAlerte !== undefined) await reglerDelaiAlerte(acces.concessionId, data.delaiAlerte);
      if (data.url !== undefined) await reglerWebhook(acces.concessionId, url);
      return { ok: true };
    } catch (e) {
      return { ok: false, erreur: e instanceof BaseRelaisAbsente ? "Le relais téléphonique n'est pas encore activé dans la base." : "Réglage non enregistré. Réessayez." };
    }
  });

/** « Forcer la bascule maintenant » : le serveur appelle le téléphone relais, qui relit qui est d'astreinte. */
export const forcerBasculeRelais = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultatRelais> => {
    const acces = await accesRelais(context).catch(() => null);
    if (!acces) return { ok: false, erreur: "Relais indisponible pour le moment. Réessayez." };
    if (!acces.ecriture) return { ok: false, erreur: "Mode Super-Admin : la bascule se lance depuis un compte de la concession." };
    const resultat = await declencherRelais(acces.concessionId);
    if (resultat === "ok") return { ok: true };
    return { ok: false, erreur: resultat === "non-configure" ? "Aucun téléphone relais n'est réglé." : "Le téléphone relais n'a pas répondu. Vérifiez qu'il est allumé et connecté." };
  });

/**
 * « Transfert d'appel » en un clic : les appels d'astreinte d'aujourd'hui vont à ce technicien (`userId` null : retour
 * au planning automatique). Ouvert à toute l'équipe de la concession. Le téléphone relais est prévenu s'il est réglé ;
 * sinon l'état est simplement enregistré.
 */
export const transfererAppelsAstreinte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid().nullable(), duree: z.enum(["prochaine", "demain"]).default("prochaine") }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatRelais> => {
    try {
      const acces = await accesRelais(context);
      if (!acces) return { ok: false, erreur: "Transfert indisponible pour le moment. Réessayez." };
      if (!acces.ecriture) return { ok: false, erreur: "Mode Super-Admin : le transfert se fait depuis un compte de la concession." };
      if (!(await lireRelais(acces.concessionId)).transfertPossible) return { ok: false, erreur: "Le transfert d'appel manuel n'est pas encore activé dans la base." };
      const fait = await transfererAppels(acces.concessionId, data.userId, context.userId, data.duree);
      if (fait === "sans-numero") return { ok: false, erreur: "Transfert impossible : ce technicien n’a pas de numéro de téléphone valide. Renseignez-le dans Paramètres → Équipe." };
      if (fait === "inconnu") return { ok: false, erreur: "Choisissez un technicien actif de votre concession avec un numéro de téléphone valide." };
      // L'enregistrement est fait : ni le téléphone relais ni le signal à l'équipe ne peuvent le faire échouer.
      await Promise.all([prevenirRelais(acces.concessionId), signalerTransfert(acces.concessionId)]);
      return { ok: true };
    } catch (e) {
      return { ok: false, erreur: e instanceof BaseRelaisAbsente ? "Le relais téléphonique n'est pas encore activé dans la base." : "Transfert non enregistré. Réessayez." };
    }
  });

export type ResultatTestRelais = ({ ok: true } & ResultatTest) | { ok: false; erreur: string };

/** « Tester le relais » : appelle le téléphone (hors consultation Super-Admin) et rend le numéro réellement renvoyé. */
export const testerRelaisAstreinte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultatTestRelais> => {
    try {
      const acces = await accesRelais(context);
      if (!acces) return { ok: false, erreur: "Relais indisponible pour le moment. Réessayez." };
      return { ok: true, ...(await testerRelais(acces.concessionId, acces.ecriture)) };
    } catch (e) {
      return { ok: false, erreur: e instanceof BaseRelaisAbsente ? "Le relais téléphonique n'est pas encore activé dans la base." : "Le test n'a pas pu être lancé. Réessayez." };
    }
  });

/** Les 10 derniers appels du téléphone relais : administrateurs seulement. */
export const chargerJournalRelais = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; actif: boolean; lignes: LigneJournal[] } | { ok: false }> => {
    try {
      const acces = await accesRelais(context);
      if (!acces) return { ok: false };
      const admin = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      const superAdmin = await context.supabase.rpc("is_super_admin");
      if (admin.data !== true && superAdmin.data !== true) return { ok: false };
      return { ok: true, ...(await lireJournal(acces.concessionId, 10)) };
    } catch {
      return { ok: false };
    }
  });

/** Alertes de relais de toutes les concessions : Super-Admin seulement. */
export const alertesRelaisSuperAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AlerteConcession[]> => {
    const superAdmin = await context.supabase.rpc("is_super_admin");
    if (superAdmin.error || superAdmin.data !== true) return [];
    try {
      return await alertesEnCours();
    } catch {
      return [];
    }
  });
