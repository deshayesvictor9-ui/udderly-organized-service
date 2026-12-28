// Liste dépannage dans le navigateur : lecture, écritures immédiates à l'écran et signal temps réel de l'équipe.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ajouterAFaire, chargerAFaire, choisirCouleurListe, cocherAFaire, effacerCocheesAFaire, lierFermeAFaire, modifierAFaire, prendreAFaire, supprimerAFaire, type EtatAFaire, type ResultatAFaire } from "./a-faire.functions";
import { useStore } from "./store";
import { annulerChangement, couleursEquipe, type LigneAFaire } from "./traite";

export function useAFaire() {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerAFaire);
  const ajouterServeur = useServerFn(ajouterAFaire);
  const modifierServeur = useServerFn(modifierAFaire);
  const cocherServeur = useServerFn(cocherAFaire);
  const supprimerServeur = useServerFn(supprimerAFaire);
  const effacerServeur = useServerFn(effacerCocheesAFaire);
  const prendreServeur = useServerFn(prendreAFaire);
  const couleurServeur = useServerFn(choisirCouleurListe);
  const lierServeur = useServerFn(lierFermeAFaire);
  const cle = useMemo(() => ["a-faire", profil.id, profil.concessionId] as const, [profil.id, profil.concessionId]);
  // Le signal temps réel rafraîchit la liste ; la relecture périodique rattrape un signal manqué (réseau coupé).
  const liste = useQuery({ queryKey: cle, queryFn: () => charger(), refetchInterval: 5 * 60_000 });
  const recu: EtatAFaire | undefined = liste.data;
  const donnees = recu && recu.etat === "ok" ? recu : undefined;

  const canal = donnees?.canal ?? "";
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "liste" }, () => void qc.invalidateQueries({ queryKey: cle }))
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal, qc, cle]);

  // L'écran réagit tout de suite ; en cas d'échec le changement est aussitôt défait (la relecture est impossible sans réseau).
  const executer = useCallback(
    async (changer: (lignes: LigneAFaire[]) => LigneAFaire[], appel: () => Promise<ResultatAFaire>, coupure = "Pas de réseau ? La modification n'a pas été enregistrée : elle est annulée à l'écran.") => {
      await qc.cancelQueries({ queryKey: cle });
      const etat = qc.getQueryData<EtatAFaire>(cle);
      const avant = etat?.etat === "ok" ? etat.lignes : [];
      const apres = changer(avant);
      qc.setQueryData<EtatAFaire>(cle, (actuel) => (actuel?.etat === "ok" ? { ...actuel, lignes: apres } : actuel));
      try {
        let r: ResultatAFaire;
        try {
          r = await appel();
        } catch {
          throw new Error(coupure);
        }
        if (!r.ok) throw new Error(r.erreur);
      } catch (e) {
        qc.setQueryData<EtatAFaire>(cle, (actuel) => (actuel?.etat === "ok" ? { ...actuel, lignes: annulerChangement(actuel.lignes, avant, apres) } : actuel));
        throw e;
      } finally {
        // Non attendue : le message d'échec ne doit pas patienter derrière une relecture sur un réseau faible.
        void qc.invalidateQueries({ queryKey: cle });
      }
    },
    [qc, cle],
  );

  const ajouter = useCallback(
    (contenu: string, fermeId: string | null = null) => {
      const maintenant = new Date().toISOString();
      const provisoire: LigneAFaire = { id: `provisoire-${maintenant}`, contenu, fait: false, faitPar: "", faitParId: null, faitLe: null, creePar: profil.nomComplet, creeLe: maintenant, prisParId: null, prisPar: "", prisLe: null, fermeId };
      return executer((lignes) => [...lignes, provisoire], () => ajouterServeur({ data: { contenu, fermeId } }));
    },
    [executer, ajouterServeur, profil.nomComplet],
  );
  const modifier = useCallback(
    (ligneId: string, contenu: string) => executer((lignes) => lignes.map((l) => (l.id === ligneId ? { ...l, contenu } : l)), () => modifierServeur({ data: { ligneId, contenu } })),
    [executer, modifierServeur],
  );
  /** `attribuer` : en cochant, une ligne que personne n'avait prise passe à mon nom (fiche d'intervention créée dans la foulée). */
  const cocher = useCallback(
    (ligneId: string, fait: boolean, attribuer = false) =>
      executer(
        (lignes) =>
          lignes.map((l) => {
            if (l.id !== ligneId) return l;
            const maintenant = new Date().toISOString();
            const coche = { ...l, fait, faitPar: fait ? profil.nomComplet : "", faitParId: fait ? profil.id : null, faitLe: fait ? maintenant : null };
            return fait && attribuer && !l.prisParId ? { ...coche, prisParId: profil.id, prisPar: profil.nomComplet, prisLe: maintenant } : coche;
          }),
        () => cocherServeur({ data: { ligneId, fait, attribuer } }),
      ),
    [executer, cocherServeur, profil.nomComplet, profil.id],
  );
  /** « Je prends » (ou reprise d'un collègue) quand `pris` est vrai, sinon je libère ma ligne. */
  const prendre = useCallback(
    (ligne: Pick<LigneAFaire, "id" | "prisParId">, pris: boolean) =>
      executer(
        (lignes) => lignes.map((l) => (l.id === ligne.id ? { ...l, prisParId: pris ? profil.id : null, prisPar: pris ? profil.nomComplet : "", prisLe: pris ? new Date().toISOString() : null } : l)),
        () => prendreServeur({ data: { ligneId: ligne.id, pris, attendu: ligne.prisParId } }),
        pris ? "« Je prends » n'a pas été enregistré (réseau coupé ou erreur) : le dépannage revient comme avant." : "La libération n'a pas été enregistrée (réseau coupé ou erreur) : le dépannage reste à votre nom.",
      ),
    [executer, prendreServeur, profil.id, profil.nomComplet],
  );
  /** Lie le dépannage à une ferme (repère GPS), ou retire le lien avec null. */
  const lierFerme = useCallback(
    (ligneId: string, fermeId: string | null) => executer((lignes) => lignes.map((l) => (l.id === ligneId ? { ...l, fermeId } : l)), () => lierServeur({ data: { ligneId, fermeId } })),
    [executer, lierServeur],
  );
  const choisirCouleur = useCallback(
    async (couleur: string | null) => {
      const r = await couleurServeur({ data: { couleur } });
      await qc.invalidateQueries({ queryKey: cle });
      if (!r.ok) throw new Error(r.erreur);
    },
    [couleurServeur, qc, cle],
  );
  const equipe = donnees?.equipe;
  const maCouleur = donnees?.maCouleur ?? null;
  // Le compte connecté compte toujours, même hors de l'équipe affichée (visite Super-Admin).
  const couleurs = useMemo(() => {
    const membres = equipe ?? [];
    return couleursEquipe(membres.some((m) => m.id === profil.id) ? membres : [...membres, { id: profil.id, couleur: maCouleur }]);
  }, [equipe, profil.id, maCouleur]);
  const supprimer = useCallback((ligneId: string) => executer((lignes) => lignes.filter((l) => l.id !== ligneId), () => supprimerServeur({ data: { ligneId } })), [executer, supprimerServeur]);
  const effacerCochees = useCallback(() => executer((lignes) => lignes.filter((l) => !l.fait), () => effacerServeur()), [executer, effacerServeur]);

  return {
    charge: liste.isSuccess || liste.isError,
    disponible: Boolean(donnees),
    /** Faux quand le Super-Admin consulte une concession cliente. */
    ecriture: donnees?.ecriture ?? false,
    lignes: donnees?.lignes ?? [],
    ajouter,
    modifier,
    cocher,
    prendre,
    lierFerme,
    /** Couleur de chaque membre de l'équipe (choisie ou attribuée automatiquement). */
    couleurs,
    /** Membres de la concession visible, avec leur couleur éventuellement choisie. */
    equipe: donnees?.equipe ?? [],
    /** Couleur choisie par le compte connecté ; null : attribuée automatiquement. */
    maCouleur,
    choisirCouleur,
    supprimer,
    effacerCochees,
  };
}
