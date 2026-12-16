// Préférences terrain du technicien connecté, gardées sur l'appareil (jamais en base).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Preferences = { sombre: boolean; texteAgrandi: boolean; recommanderParDefaut: boolean };

const DEFAUT: Preferences = { sombre: false, texteAgrandi: false, recommanderParDefaut: false };
const cle = (userId: string) => `laitsfix:preferences:${userId}`;

export function lirePreferences(brut: string | null): Preferences {
  try {
    const v: unknown = brut ? JSON.parse(brut) : null;
    if (typeof v !== "object" || v === null) return DEFAUT;
    const r = v as Record<string, unknown>;
    return { sombre: r["sombre"] === true, texteAgrandi: r["texteAgrandi"] === true, recommanderParDefaut: r["recommanderParDefaut"] === true };
  } catch {
    return DEFAUT;
  }
}

type Valeur = { preferences: Preferences; regler: (changement: Partial<Preferences>) => void };
const Contexte = createContext<Valeur>({ preferences: DEFAUT, regler: () => {} });

/** Monté uniquement sur les pages connectées (rendues dans le navigateur). */
export function PreferencesProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(DEFAUT);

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
          window.localStorage.setItem(cle(userId), JSON.stringify(apres));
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
