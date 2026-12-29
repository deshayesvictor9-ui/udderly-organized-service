// « Mes onglets & menu » dans le navigateur : affichage immédiat depuis l'appareil, puis le profil en base fait foi.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { chargerMenu, enregistrerMenu, type MenuServeur } from "./menu.functions";
import { useStore } from "./store";
import { lireNavPreferences, menuVisible, navPreferencesDe, reglageMenu, type LigneMenu, type NavPreferences, type OngletMenu } from "./traite";

/** `aEnvoyer` : un réglage fait sur cet appareil n'a pas encore pu être enregistré sur le profil (hors ligne). */
type Garde = { prefs: NavPreferences | null; aEnvoyer: boolean };
type Valeur = { lignes: LigneMenu[]; changer: (lignes: LigneMenu[]) => void; reinitialiser: () => void; enAttente: boolean };
export type ValeurMenu = Valeur & { /** Onglets affichés, dans l'ordre. */ visibles: OngletMenu[]; personnalise: boolean };

const cle = (userId: string) => `laitsfix:menu:${userId}`;
const DELAI_ENVOI = 600;

function lireGarde(userId: string): Garde {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(cle(userId)) ?? "null");
    if (typeof v === "object" && v !== null) return { prefs: lireNavPreferences((v as Record<string, unknown>)["prefs"]), aEnvoyer: (v as Record<string, unknown>)["aEnvoyer"] === true };
  } catch {
    // Stockage indisponible ou illisible : menu d'origine en attendant le profil.
  }
  return { prefs: null, aEnvoyer: false };
}

function garder(userId: string, garde: Garde): void {
  try {
    window.localStorage.setItem(cle(userId), JSON.stringify(garde));
  } catch {
    // Stockage indisponible : le réglage reste celui du profil.
  }
}

const Contexte = createContext<Valeur | null>(null);

/** Monté sur les pages connectées (rendues dans le navigateur), sous le StoreProvider. */
export function MenuProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerMenu);
  const enregistrer = useServerFn(enregistrerMenu);
  const [garde, setGarde] = useState<Garde>(() => lireGarde(userId));
  const actuelle = useRef(garde);
  actuelle.current = garde;
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleRequete = useMemo(() => ["menu", userId] as const, [userId]);
  const serveur = useQuery({ queryKey: cleRequete, queryFn: () => charger(), staleTime: Infinity, retry: 1 });

  const envoyer = useCallback(async () => {
    const envoye = actuelle.current.prefs;
    try {
      const r = await enregistrer({ data: { prefs: envoye } });
      if (!r.ok) return;
    } catch {
      // Hors ligne : le réglage reste sur l'appareil et repartira au retour du réseau.
      return;
    }
    // Un autre changement a pu arriver pendant l'envoi : lui seul lèvera le drapeau.
    if (actuelle.current.prefs !== envoye) return;
    const apres: Garde = { prefs: envoye, aEnvoyer: false };
    garder(userId, apres);
    setGarde(apres);
    const enregistre: MenuServeur = { ok: true, prefs: envoye };
    qc.setQueryData<MenuServeur>(cleRequete, enregistre);
  }, [enregistrer, userId, qc, cleRequete]);

  // Le profil en base fait foi, sauf si un réglage de cet appareil attend encore d'être envoyé.
  const recu = serveur.data;
  useEffect(() => {
    if (!recu?.ok) return;
    if (actuelle.current.aEnvoyer) {
      void envoyer();
      return;
    }
    if (JSON.stringify(actuelle.current.prefs) === JSON.stringify(recu.prefs)) return;
    const apres: Garde = { prefs: recu.prefs, aEnvoyer: false };
    garder(userId, apres);
    setGarde(apres);
  }, [recu, userId, envoyer]);

  useEffect(() => {
    const retour = () => {
      if (actuelle.current.aEnvoyer) void envoyer();
    };
    window.addEventListener("online", retour);
    return () => {
      window.removeEventListener("online", retour);
      if (minuterie.current) clearTimeout(minuterie.current);
    };
  }, [envoyer]);

  const role = profil.role;
  const superAdmin = profil.superAdmin;
  const ongletConseil = profil.conseil?.onglet === true;
  const appliquer = useCallback(
    (prefs: NavPreferences | null) => {
      const apres: Garde = { prefs, aEnvoyer: true };
      garder(userId, apres);
      actuelle.current = apres;
      setGarde(apres);
      if (minuterie.current) clearTimeout(minuterie.current);
      minuterie.current = setTimeout(() => void envoyer(), DELAI_ENVOI);
    },
    [userId, envoyer],
  );
  const changer = useCallback((lignes: LigneMenu[]) => appliquer(navPreferencesDe(lignes, { role, superAdmin, conseil: { onglet: ongletConseil } })), [appliquer, role, superAdmin, ongletConseil]);
  const reinitialiser = useCallback(() => appliquer(null), [appliquer]);

  const valeur = useMemo<Valeur>(() => ({ lignes: reglageMenu(garde.prefs, { role, superAdmin, conseil: { onglet: ongletConseil } }), changer, reinitialiser, enAttente: garde.aEnvoyer }), [garde, role, superAdmin, ongletConseil, changer, reinitialiser]);
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

const SANS_EFFET = () => {};

/** Menu du compte connecté ; hors du fournisseur (essais, écrans isolés) : le menu d'origine de son rôle. */
export function useMenu(): ValeurMenu {
  const fourni = useContext(Contexte);
  const { profil } = useStore();
  const role = profil.role;
  const superAdmin = profil.superAdmin;
  const ongletConseil = profil.conseil?.onglet === true;
  return useMemo(() => {
    const compte = { role, superAdmin, conseil: { onglet: ongletConseil } };
    const base: Valeur = fourni ?? { lignes: reglageMenu(null, compte), changer: SANS_EFFET, reinitialiser: SANS_EFFET, enAttente: false };
    return { ...base, visibles: menuVisible(base.lignes), personnalise: navPreferencesDe(base.lignes, compte) !== null };
  }, [fourni, role, superAdmin, ongletConseil]);
}
