import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire } from "./a-faire.server";
import { emailValide, htmlRapport, objetRapport, rapportMail, type ResultatEnvoiRapport } from "./rapport-mail";
import { envoyerParBrevo } from "./rapport-mail.server";
import { optionsDe } from "./options-concession.server";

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
      const acces = await accesAFaire(context.supabase);
      if (!acces?.ecriture) return { ok: false, erreur: "Envoi impossible pendant la consultation d'une concession." };
      // Coupé par le Super-Admin pour cette concession : rien ne part, quel que soit l'écran qui le demande.
      if (!(await optionsDe(acces.concessionId)).envoiMail) return { ok: false, erreur: "L'envoi des rapports aux clients par e-mail est désactivé pour votre concession." };
      const lue = await context.supabase.from("interventions").select("id, ferme_id, equipement_id").eq("id", data.interventionId).eq("concession_id", acces.concessionId).maybeSingle();
      if (lue.error || !lue.data) return { ok: false, erreur: "Le rapport n'a pas été envoyé : intervention introuvable dans votre concession." };
      let fermeId = lue.data.ferme_id;
      if (!fermeId && lue.data.equipement_id) fermeId = (await context.supabase.from("equipements").select("ferme_id").eq("id", lue.data.equipement_id).maybeSingle()).data?.ferme_id ?? null;
      const concession = await context.supabase.from("concessions").select("secretary_email").eq("id", acces.concessionId).maybeSingle();

      const envoi = await envoyerParBrevo(
        { destinataire: data.destinataire, objet: objetRapport(data.rapport), html: htmlRapport(data.rapport, { pdfJoint: data.pdf !== null }), ...(data.pdf ? { pdf: { nom: data.nomFichier, base64: data.pdf } } : {}) },
        concession.data?.secretary_email ?? "",
      );
      if (!envoi.ok) return envoi;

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
