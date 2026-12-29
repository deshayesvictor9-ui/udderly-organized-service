import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";
import { emailValide, htmlConseil, htmlRapport, objetConseil, objetRapport, rapportMail, type ResultatEnvoiRapport } from "./rapport-mail";
import { envoyerParBrevo } from "./rapport-mail.server";
import { MAILS_PAR_JOUR, PLAFOND_MAILS } from "./quotas";
import { prendreUneUnite } from "./quotas.server";
import { optionsDe } from "./options-concession.server";
import { refusConcession } from "./acces-concession.server";
import { estConseil, separerPresenceClient } from "./traite";

const saisie = z.object({
  interventionId: z.string().uuid(),
  destinataire: z.string().trim().max(320).refine(emailValide),
  /** Garder cette adresse sur la fiche ferme. */
  memoriser: z.boolean(),
  rapport: rapportMail,
  /** PDF du rapport en base64 (commence par « %PDF- ») ; null : mail sans pièce jointe. */
  pdf: z.string().max(10_000_000).regex(/^JVBERi0[A-Za-z0-9+/]*={0,2}$/).nullable(),
  nomFichier: z.string().max(200).regex(/^[\w.\- ]+\.pdf$/i),
});

/**
 * Envoie le rapport d'une intervention au client. L'intervention doit être visible du compte (son client, donc sa
 * concession) et déjà enregistrée ; jamais pendant la consultation d'une concession par le Super-Admin.
 */
export const envoyerRapportMail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saisie.parse(d))
  .handler(async ({ data, context }): Promise<ResultatEnvoiRapport> => {
    try {
      // Concession en attente : aucun e-mail Brevo.
      const refus = await refusConcession(context.supabase);
      if (refus) return { ok: false, erreur: refus };
      const acces = await accesAFaire(context.supabase);
      if (!acces?.ecriture) return { ok: false, erreur: "Envoi impossible pendant la consultation d'une concession." };
      // Coupé par le Super-Admin pour cette concession : rien ne part, quel que soit l'écran qui le demande.
      if (!(await optionsDe(acces.concessionId)).envoiMail) return { ok: false, erreur: "L'envoi des rapports aux clients par e-mail est désactivé pour votre concession." };
      const lue = await context.supabase.from("interventions").select("id, ferme_id, equipement_id, equipement_ids, other_equipment_label, type, date, duration_minutes, problem_description, work_done, tech_name").eq("id", data.interventionId).eq("concession_id", acces.concessionId).maybeSingle();
      if (lue.error || !lue.data) return { ok: false, erreur: "Le rapport n'a pas été envoyé : intervention introuvable dans votre concession." };
      let fermeId = lue.data.ferme_id;
      if (!fermeId && lue.data.equipement_id) fermeId = (await context.supabase.from("equipements").select("ferme_id").eq("id", lue.data.equipement_id).maybeSingle()).data?.ferme_id ?? null;
      const concession = await context.supabase.from("concessions").select("secretary_email, name").eq("id", acces.concessionId).maybeSingle();

      // Conseil de performance : modèle distinct, rédigé ici d'après la fiche enregistrée (jamais d'après le navigateur).
      const conseil = estConseil(lue.data);
      const message = conseil
        ? await messageConseil(context.supabase, lue.data, fermeId, concession.data?.name ?? "")
        : { objet: objetRapport(data.rapport), html: htmlRapport(data.rapport, { pdfJoint: data.pdf !== null }), ...(data.pdf ? { pdf: { nom: data.nomFichier, base64: data.pdf } } : {}) };
      if (!message) return { ok: false, erreur: "Le compte-rendu n'a pas pu être préparé. Réessayez." };

      const prise = await prendreUneUnite("mail_rapport_consommer", "mail_rapport_rendre", { p_concession: acces.concessionId }, MAILS_PAR_JOUR);
      if (!prise.ok) return { ok: false, erreur: prise.atteint ? PLAFOND_MAILS : "Le rapport n'a pas été envoyé. Réessayez." };
      let envoi: Awaited<ReturnType<typeof envoyerParBrevo>>;
      try {
        envoi = await envoyerParBrevo({ destinataire: data.destinataire, ...message }, concession.data?.secretary_email ?? "");
      } catch (e) {
        await prise.rendre();
        throw e;
      }
      if (!envoi.ok) {
        await prise.rendre();
        return envoi;
      }
      if (conseil) await noterEnvoiConseil(data.interventionId, acces.concessionId, data.destinataire);

      let memorise = true;
      if (data.memoriser) {
        // Avec le client de l'appelant : seule une ferme de sa concession peut être touchée, et seulement son e-mail.
        const ecrit = fermeId ? await context.supabase.from("fermes").update({ email: data.destinataire }).eq("id", fermeId).select("id").maybeSingle() : null;
        memorise = Boolean(ecrit && !ecrit.error && ecrit.data);
        if (ecrit?.error) console.error("envoyerRapportMail (e-mail de la ferme):", ecrit.error.message);
      }
      return { ok: true, email: data.destinataire, memorise };
    } catch (e) {
      console.error("envoyerRapportMail:", e instanceof Error ? e.message : e);
      return { ok: false, erreur: "Le rapport n'a pas été envoyé. Réessayez." };
    }
  });

type FicheConseil = { equipement_id: string | null; equipement_ids: string[] | null; other_equipment_label: string | null; date: string; duration_minutes: number | null; problem_description: string; work_done: string; tech_name: string };

async function messageConseil(supabase: SupabaseClient<Database>, fiche: FicheConseil, fermeId: string | null, concession: string): Promise<{ objet: string; html: string } | null> {
  const ids = [...new Set([...(fiche.equipement_id ? [fiche.equipement_id] : []), ...(fiche.equipement_ids ?? [])])];
  const [ferme, robots] = await Promise.all([
    fermeId ? supabase.from("fermes").select("name, city").eq("id", fermeId).maybeSingle() : null,
    ids.length > 0 ? supabase.from("equipements").select("id, name").in("id", ids) : null,
  ]);
  if (ferme?.error || robots?.error) return null;
  const nomDe = new Map((robots?.data ?? []).map((r) => [r.id, r.name]));
  const noms = [...ids.map((id) => nomDe.get(id) ?? "").filter(Boolean), ...(fiche.other_equipment_label?.trim() ? [fiche.other_equipment_label.trim()] : [])];
  const d = {
    concession,
    ferme: ferme?.data?.name ?? "",
    ville: ferme?.data?.city ?? "",
    robots: noms.join(", "),
    date: fiche.date,
    dureeMinutes: fiche.duration_minutes,
    conseils: separerPresenceClient(fiche.problem_description || fiche.work_done).texte,
    conseiller: fiche.tech_name,
  };
  return { objet: objetConseil(d), html: htmlConseil(d) };
}

/** Statut d'envoi partagé avec l'équipe ; un échec d'écriture ne fait jamais croire que le mail n'est pas parti. */
async function noterEnvoiConseil(interventionId: string, concessionId: string, destinataire: string): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await (supabaseAdmin as unknown as SupabaseClient).from("interventions_mail").upsert({ intervention_id: interventionId, concession_id: concessionId, destinataire, envoye_le: new Date().toISOString() }, { onConflict: "intervention_id" });
    if (r.error) console.error("noterEnvoiConseil:", r.error.message);
  } catch (e) {
    console.error("noterEnvoiConseil:", e instanceof Error ? e.message : e);
  }
}
