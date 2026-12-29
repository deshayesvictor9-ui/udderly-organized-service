// Branche le cache hors ligne sur les lectures de `StoreProvider` : sauvegarde après chaque lecture réussie,
// restauration quand le réseau manque.
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { effacerHorsLigne, garderHorsLigne, lireHorsLigne, NOMS_SOCLE, ouvrirCompteHorsLigne, type NomSocle, type Socle } from "./cache-hors-ligne";
import { estPanneReseau } from "./traite";

/** Date posée sur une donnée relue de l'appareil : toujours périmée, donc relue dès que possible, et jamais réécrite. */
const DU_CACHE = 1;
const RELECTURE_MS = 60_000;

type Lecture<T> = { data: T | undefined; dataUpdatedAt: number; fetchStatus: string; failureReason: unknown };
// Le profil lu peut être nul : compte rattaché à aucune concession.
export type LecturesSocle = { [N in NomSocle]: N extends "profil" ? Lecture<Socle[N] | null> : Lecture<Socle[N]> };

const coupee = (q: Lecture<unknown>) =>
  q.data === undefined &&
  (q.fetchStatus === "paused" || (q.failureReason != null && (estPanneReseau(q.failureReason) || /délai réseau/i.test(String((q.failureReason as Error).message)))));

/** Le serveur a répondu et refuse l'accès : ce n'est pas une panne de réseau. */
const estRefus = (erreur: unknown) => erreur instanceof Error && /permission denied|row-level security|not authorized|unauthorized|forbidden|jwt|jws/i.test(erreur.message);

/**
 * Sans jeton valable (renouvellement impossible sur réseau faible), la demande part sans le compte et la base la
 * refuse : ce refus-là ne dit rien des droits de la personne.
 */
async function jetonValable(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session && (data.session.expires_at ?? 0) * 1000 > Date.now());
  } catch {
    return false;
  }
}

/** Garde chaque lecture réussie du serveur ; une donnée relue de l'appareil n'est jamais réécrite. */
function useGarder<N extends NomSocle>(userId: string, autorise: boolean, nom: N, lecture: Lecture<Socle[N]>, filtrer?: (v: Socle[N]) => Socle[N]): void {
  const { data, dataUpdatedAt } = lecture;
  useEffect(() => {
    if (!autorise || !data || dataUpdatedAt <= DU_CACHE) return;
    void garderHorsLigne(userId, nom, filtrer ? filtrer(data) : data);
    // `filtrer` est recréé à chaque rendu et ne dépend que de la date de début, fixe.
  }, [data, dataUpdatedAt, autorise, userId, nom]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Rend vrai tant qu'au moins une donnée affichée vient de l'appareil. */
export function useSocleHorsLigne(userId: string, cles: Record<NomSocle, QueryKey>, lectures: LecturesSocle, debutRecent: string): boolean {
  const qc = useQueryClient();
  useEffect(() => ouvrirCompteHorsLigne(userId), [userId]);

  // Accès refusé à ce compte : sa copie part, ce qui en était affiché aussi, jusqu'à une nouvelle lecture réussie.
  const [refuse, setRefuse] = useState(false);
  const motif = lectures.profil.failureReason;
  useEffect(() => {
    if (!estRefus(motif)) return;
    void jetonValable().then((valable) => {
      if (!valable) return;
      setRefuse(true);
      void effacerHorsLigne(userId);
      for (const nom of NOMS_SOCLE) {
        if (qc.getQueryState(cles[nom])?.dataUpdatedAt === DU_CACHE) void qc.resetQueries({ queryKey: cles[nom], exact: true });
      }
    });
  }, [motif, userId, cles, qc]);
  const profilLu = lectures.profil.dataUpdatedAt;
  useEffect(() => {
    if (profilLu > DU_CACHE) setRefuse(false);
  }, [profilLu]);

  const coupure = !refuse && (NOMS_SOCLE.some((n) => coupee(lectures[n])) || (lectures.profil.data === undefined && typeof navigator !== "undefined" && !navigator.onLine));
  useEffect(() => {
    if (!coupure) return;
    let actif = true;
    void lireHorsLigne(userId).then((socle) => {
      // Sans le profil, les fermes et le parc, l'application ne peut pas s'afficher.
      if (!actif || !socle.profil || !socle.fermes || !socle.equipements) return;
      for (const nom of NOMS_SOCLE) {
        if (socle[nom] !== undefined && qc.getQueryData(cles[nom]) === undefined) qc.setQueryData(cles[nom], socle[nom], { updatedAt: DU_CACHE });
      }
    });
    return () => {
      actif = false;
    };
  }, [coupure, userId, cles, qc]);

  const profil = lectures.profil.dataUpdatedAt > DU_CACHE ? lectures.profil.data : undefined;
  // Réponse du serveur « pas d'accès » ou concession consultée par le Super-Admin : rien ne reste sur l'appareil.
  const interdit = profil === null || Boolean(profil && (profil.suspendue || profil.enAttente || profil.inspection));
  const autorise = !refuse && !interdit && Boolean(lectures.profil.data);
  useEffect(() => {
    if (interdit) void effacerHorsLigne(userId);
  }, [interdit, userId]);

  useGarder(userId, autorise, "profil", lectures.profil as Lecture<Socle["profil"]>);
  useGarder(userId, autorise, "fermes", lectures.fermes);
  useGarder(userId, autorise, "equipements", lectures.equipements);
  // La fenêtre récente seulement, même après « tout l'historique ».
  useGarder(userId, autorise, "interventions", lectures.interventions, (liste) => liste.filter((i) => i.date >= debutRecent || !i.saisiCodial));
  useGarder(userId, autorise, "rappels", lectures.rappels);
  useGarder(userId, autorise, "equipe", lectures.equipe);

  const depuisCache = NOMS_SOCLE.some((n) => lectures[n].data !== undefined && lectures[n].dataUpdatedAt === DU_CACHE);
  useEffect(() => {
    if (!depuisCache) return;
    // En zone faible le navigateur ne signale pas toujours le retour du réseau : on relit aussi à intervalle régulier.
    const relire = () => {
      for (const nom of NOMS_SOCLE) void qc.refetchQueries({ queryKey: cles[nom] }, { cancelRefetch: false });
    };
    const minuterie = window.setInterval(() => {
      if (navigator.onLine) relire();
    }, RELECTURE_MS);
    window.addEventListener("online", relire);
    return () => {
      window.clearInterval(minuterie);
      window.removeEventListener("online", relire);
    };
  }, [depuisCache, cles, qc]);
  return depuisCache;
}
