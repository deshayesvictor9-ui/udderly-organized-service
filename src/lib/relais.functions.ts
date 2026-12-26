import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire } from "./a-faire.server";
import { webhookValide } from "./relais-regles";
import { BaseRelaisAbsente, declencherRelais, lireRelais, reglerWebhook } from "./relais.server";

/** L'adresse du téléphone relais n'est jamais renvoyée au navigateur : seulement « réglé » ou non. */
export type EtatRelais =
  | { etat: "ok"; configure: boolean; nom: string | null; confirmation: string | null; ecriture: boolean; admin: boolean }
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
      return { etat: "ok", configure: relais.webhook !== null, nom: relais.nom, confirmation: relais.confirmation, ecriture: acces.ecriture, admin };
    } catch (e) {
      return e instanceof BaseRelaisAbsente ? { etat: "base-absente", admin } : { etat: "indisponible" };
    }
  });

/** Adresse Webhook MacroDroid du téléphone relais (null : la retirer). Administrateurs seulement. */
export const reglerRelais = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ url: z.string().trim().max(500).nullable() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatRelais> => {
    try {
      const acces = await accesRelais(context);
      if (!acces?.admin) return { ok: false, erreur: "Seul un administrateur peut régler le téléphone relais." };
      const url = data.url || null;
      if (url && !webhookValide(url)) return { ok: false, erreur: "Collez l'adresse Webhook donnée par MacroDroid (elle commence par https://trigger.macrodroid.com/)." };
      await reglerWebhook(acces.concessionId, url);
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
