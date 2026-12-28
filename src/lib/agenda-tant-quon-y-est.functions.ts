import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire } from "./a-faire.server";
import { synchroniserTantQuOnYEst, type ResultatSynchro } from "./agenda-tant-quon-y-est.server";

/** La concession est toujours déduite du compte par le serveur ; rien n'est écrit pendant une visite Super-Admin. */
export const synchroniserAgendaTantQuOnYEst = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResultatSynchro> => {
    try {
      const acces = await accesAFaire(context.supabase);
      if (!acces?.ecriture) return { etat: "refuse" };
      return await synchroniserTantQuOnYEst(acces.concessionId);
    } catch (e) {
      console.error("synchro agenda « Tant que tu y es »:", e instanceof Error ? e.message : e);
      return { etat: "erreur" };
    }
  });
