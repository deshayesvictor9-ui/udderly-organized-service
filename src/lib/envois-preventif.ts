// Identifiant d'envoi d'un rapport préventif, gardé par robot entre deux tentatives : après un échec partiel de
// « Marquer fait », rejouer retrouve les rapports déjà créés au lieu d'en créer des doublons.
const CLE = "laitsfix:envois-preventif";
const memoire = new Map<string, string>();
let relu = false;

function relire(): void {
  if (relu) return;
  relu = true;
  try {
    const lu: unknown = JSON.parse(window.localStorage.getItem(CLE) ?? "null");
    if (typeof lu !== "object" || lu === null) return;
    for (const [cle, id] of Object.entries(lu)) if (typeof id === "string") memoire.set(cle, id);
  } catch {
    // Stockage indisponible : les identifiants ne vivent que le temps de la session.
  }
}

function garder(): void {
  try {
    if (memoire.size === 0) window.localStorage.removeItem(CLE);
    else window.localStorage.setItem(CLE, JSON.stringify(Object.fromEntries(memoire)));
  } catch {
    // Voir relire().
  }
}

/** Clé d'un rapport : le compte, la ferme, la date, le kit et le robot. */
export const cleEnvoiPreventif = (userId: string, fermeId: string, date: string, kit: number | null, equipementId: string) => [userId, fermeId, date, kit ?? "", equipementId].join("|");

/** Le même identifiant tant que l'envoi de cette clé n'a pas été confirmé ; `creer` n'est appelé que la première fois. */
export function demandeEnvoiPreventif(cle: string, creer: () => string): string {
  relire();
  const connu = memoire.get(cle);
  if (connu) return connu;
  const id = creer();
  memoire.set(cle, id);
  garder();
  return id;
}

/** Tous les rapports sont créés : leurs identifiants ne servent plus. */
export function oublierEnvoisPreventif(cles: readonly string[]): void {
  relire();
  for (const cle of cles) { memoire.delete(cle); memoire.delete(`${cle}:visite`); }
  garder();
}

/** Un kit non précisé est déduit une seule fois, pas à nouveau après lecture du rapport créé. */
export function visiteEnvoiPreventif(cle: string, calculer: () => number): number {
  relire();
  const key = `${cle}:visite`;
  const connu = Number(memoire.get(key));
  if (Number.isInteger(connu) && connu >= 1 && connu <= 12) return connu;
  const visite = calculer();
  memoire.set(key, String(visite));
  garder();
  return visite;
}
