// Préférences terrain du technicien connecté, gardées sur l'appareil (jamais en base).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { appliGps, type AppliGps } from "./traite";

/** `barre` : disposition choisie de la barre du bas (null = disposition d'origine) ; elle est filtrée par les droits du compte à l'affichage (`reglageBarre`). */
/** `notifications` : cet appareil reçoit les notifications (false = retiré du compte) ; `sonMessages` : son et vibration quand l'application est ouverte. */
/** `gps` : application d'itinéraire choisie pour « Y aller » (null = pas encore demandé). */
export type Preferences = { sombre: boolean; texteAgrandi: boolean; recommanderParDefaut: boolean; barre: { onglets: string[]; plus: boolean } | null; gps: AppliGps | null; notifications: boolean; sonMessages: boolean };

// « À commander » est coché d'office sur chaque nouvelle pièce (demandé le 22/12/2026) ; l'interrupteur des Paramètres permet de l'enlever.
const DEFAUT: Preferences = { sombre: false, texteAgrandi: false, recommanderParDefaut: true, barre: null, gps: null, notifications: true, sonMessages: true };
/** Version des réglages gardés : avant la 2, « À commander » décoché n'était pas un choix, seulement l'ancienne valeur d'origine. */
const VERSION = 2;
const cle = (userId: string) => `laitsfix:preferences:${userId}`;

export function lirePreferences(brut: string | null): Preferences {
  try {
    const v: unknown = brut ? JSON.parse(brut) : null;
    if (typeof v !== "object" || v === null) return DEFAUT;
    const r = v as Record<string, unknown>;
    const b = r["barre"];
    const barre = typeof b === "object" && b !== null && Array.isArray((b as Record<string, unknown>)["onglets"])
      ? { onglets: ((b as Record<string, unknown>)["onglets"] as unknown[]).filter((o): o is string => typeof o === "string").slice(0, 20), plus: (b as Record<string, unknown>)["plus"] !== false }
      : null;
    return { sombre: r["sombre"] === true, texteAgrandi: r["texteAgrandi"] === true, recommanderParDefaut: r["v"] === VERSION ? r["recommanderParDefaut"] !== false : true, barre, gps: appliGps(r["gps"]), notifications: r["notifications"] !== false, sonMessages: r["sonMessages"] !== false };
  } catch {
    return DEFAUT;
  }
}

type Valeur = { preferences: Preferences; regler: (changement: Partial<Preferences>) => void };
const Contexte = createContext<Valeur>({ preferences: DEFAUT, regler: () => {} });

/** Monté uniquement sur les pages connectées (rendues dans le navigateur). */
export function PreferencesProvider({ userId, children }: { userId: string; children: ReactNode }) {
  // Lues dès le premier rendu : un appareil dont les notifications sont coupées ne doit pas se réinscrire le temps d'un chargement.
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      return typeof window === "undefined" ? DEFAUT : lirePreferences(window.localStorage.getItem(cle(userId)));
    } catch {
      return DEFAUT;
    }
  });

  useEffect(() => {
    try {
      setPreferences(lirePreferences(window.localStorage.getItem(cle(userId))));
    } catch {
      setPreferences(DEFAUT);
    }
  }, [userId]);

  // Le thème et la taille du texte s'appliquent à toute la page, et se retirent à la déconnexion.
  useEffect(() => {
    const racine = document.documentElement;
    racine.classList.toggle("dark", preferences.sombre);
    racine.classList.toggle("texte-agrandi", preferences.texteAgrandi);
    return () => racine.classList.remove("dark", "texte-agrandi");
  }, [preferences.sombre, preferences.texteAgrandi]);

  const regler = useCallback(
    (changement: Partial<Preferences>) =>
      setPreferences((avant) => {
        const apres = { ...avant, ...changement };
        try {
          window.localStorage.setItem(cle(userId), JSON.stringify({ ...apres, v: VERSION }));
        } catch {
          // Stockage indisponible : le réglage vaut pour cette session.
        }
        return apres;
      }),
    [userId],
  );

  const valeur = useMemo(() => ({ preferences, regler }), [preferences, regler]);
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function usePreferences(): Valeur {
  return useContext(Contexte);
}
