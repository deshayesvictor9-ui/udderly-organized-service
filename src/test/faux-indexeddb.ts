// IndexedDB en mémoire, juste ce qu'utilise le cache hors ligne (aucune dépendance de test ajoutée).
export function fauxIndexedDB() {
  const donnees = new Map<string, unknown>();
  const requete = <T>(valeur: () => T) => {
    const r: { result?: T; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null; onupgradeneeded: (() => void) | null } = { error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
    queueMicrotask(() => {
      try {
        r.result = valeur();
        r.onsuccess?.();
      } catch (e) {
        r.error = e;
        r.onerror?.();
      }
    });
    return r;
  };
  const magasin = {
    get: (cle: string) => requete(() => structuredClone(donnees.get(cle))),
    put: (valeur: unknown, cle: string) => {
      const copie = structuredClone(valeur);
      return requete(() => void donnees.set(cle, copie));
    },
    delete: (cle: string) => requete(() => void donnees.delete(cle)),
  };
  const base = { close: () => {}, createObjectStore: () => magasin, transaction: () => ({ objectStore: () => magasin }) };
  return { donnees, indexedDB: { open: () => requete(() => base) } };
}
