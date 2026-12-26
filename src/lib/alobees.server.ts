// Planning Alobees, côté serveur uniquement : la clé `ALOBEES_API_KEY` ne quitte jamais le serveur.
// Emplacement du branchement : tant que la clé n'est pas enregistrée, l'Agenda affiche « Connexion Alobees non configurée ».

/** Une intervention planifiée, déjà réduite à ce que l'Agenda affiche. */
export type RendezVous = {
  id: string;
  /** Compte Lait's Track du technicien quand il est reconnu, sinon null. */
  techId: string | null;
  technicien: string;
  /** Date et heure locales, « 2026-12-21T08:30 ». */
  debut: string;
  fin: string;
  titre: string;
  lieu: string;
};

export type PlanningAlobees =
  | { etat: "non-configure" }
  /** La clé est enregistrée, mais la lecture du planning n'est pas encore écrite. */
  | { etat: "a-brancher" }
  | { etat: "ok"; rendezVous: RendezVous[] }
  | { etat: "erreur" };

export type EtatAlobees = PlanningAlobees["etat"];

export function alobeesConfigure(): boolean {
  return Boolean(process.env["ALOBEES_API_KEY"]?.trim());
}

/**
 * Interventions planifiées entre deux dates (incluses) pour la concession.
 * À brancher ici : appeler l'API Alobees avec `process.env["ALOBEES_API_KEY"]` (lue dans cette fonction, jamais au
 * chargement du fichier), convertir chaque réponse en `RendezVous`, et renvoyer `{ etat: "ok", rendezVous }`
 * (ou `{ etat: "erreur" }` si Alobees ne répond pas). Ne jamais renvoyer la clé ni la réponse brute au navigateur.
 */
export async function lirePlanningAlobees(_periode: { debut: string; fin: string }): Promise<PlanningAlobees> {
  if (!alobeesConfigure()) return { etat: "non-configure" };
  return { etat: "a-brancher" };
}
