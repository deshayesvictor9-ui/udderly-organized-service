import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { refusConcession } from "./acces-concession.server";
import { analyserAvecGemini } from "./dictee.server";
import { DICTEES_PAR_JOUR, LIMITE_DICTEE } from "./quotas";
import { prendreUneUnite } from "./quotas.server";
import { champsDepuisDictee, type ChampsDictes } from "./traite";

const FORMATS = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav", "audio/aac", "audio/flac"];

const dictee = z.object({
  // Environ 6 Mo d'audio : bien plus qu'une dictée de cinq minutes.
  audio: z
    .string()
    .min(1)
    .max(8_000_000)
    .regex(/^[A-Za-z0-9+/=]+$/),
  mimeType: z
    .string()
    .max(100)
    .transform((m) => (m.split(";")[0] ?? "").trim().toLowerCase())
    .refine((m) => FORMATS.includes(m)),
});

export type ResultatDictee = { ok: true; champs: ChampsDictes } | { ok: false; erreur: string };

/** Analyse la dictée d'un membre connecté et renvoie les champs du formulaire. N'enregistre rien. */
export const analyserAudioIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => dictee.parse(d))
  .handler(async ({ data, context }): Promise<ResultatDictee> => {
    const refus = await refusConcession(context.supabase);
    if (refus) return { ok: false, erreur: refus };
    const prise = await prendreUneUnite("dictee_consommer_appel", "dictee_rendre_appel", { p_user: context.userId }, DICTEES_PAR_JOUR);
    if (!prise.ok) return { ok: false, erreur: prise.atteint ? LIMITE_DICTEE : "ia_indisponible" };
    let reponse: Awaited<ReturnType<typeof analyserAvecGemini>>;
    try {
      reponse = await analyserAvecGemini(data.audio, data.mimeType, process.env["GEMINI_API_KEY"]);
    } catch (e) {
      await prise.rendre();
      throw e;
    }
    if (!reponse.ok) {
      await prise.rendre();
      return reponse;
    }
    const champs = champsDepuisDictee(reponse.donnees);
    return champs ? { ok: true, champs } : { ok: false, erreur: "ia_illisible" };
  });
