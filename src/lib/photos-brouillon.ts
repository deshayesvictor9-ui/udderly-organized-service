// Photos du brouillon d'intervention : gardées sur l'appareil (IndexedDB, trop lourdes pour localStorage)
// jusqu'à l'enregistrement confirmé. Tout échec de stockage est silencieux : la saisie reste à l'écran.

export type PhotoGardee = { id: string; image: Blob; chemin?: string };

const BASE = "laitsfix-brouillons";
const MAGASIN = "photos";

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const demande = indexedDB.open(BASE, 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore(MAGASIN);
    demande.onsuccess = () => resolve(demande.result);
    demande.onerror = () => reject(demande.error);
  });
}

async function operer<T>(mode: IDBTransactionMode, action: (magasin: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await ouvrir();
  try {
    return await new Promise<T>((resolve, reject) => {
      const requete = action(base.transaction(MAGASIN, mode).objectStore(MAGASIN));
      requete.onsuccess = () => resolve(requete.result);
      requete.onerror = () => reject(requete.error);
    });
  } finally {
    base.close();
  }
}

export async function lirePhotosBrouillon(cle: string): Promise<PhotoGardee[]> {
  try {
    const lu = await operer<unknown>("readonly", (m) => m.get(cle));
    if (!Array.isArray(lu)) return [];
    return lu.filter((p): p is PhotoGardee => typeof p === "object" && p !== null && typeof (p as PhotoGardee).id === "string" && (p as PhotoGardee).image instanceof Blob);
  } catch {
    return [];
  }
}

export async function garderPhotosBrouillon(cle: string, photos: PhotoGardee[]): Promise<void> {
  try {
    if (photos.length === 0) await operer("readwrite", (m) => m.delete(cle));
    else await operer("readwrite", (m) => m.put(photos.map((p) => ({ id: p.id, image: p.image, ...(p.chemin ? { chemin: p.chemin } : {}) })), cle));
  } catch {
    // Stockage indisponible : les photos restent à l'écran.
  }
}

/** Change la clé des photos d'un brouillon (reprise des brouillons d'avant la séparation par compte). */
export async function deplacerPhotosBrouillon(ancienne: string, nouvelle: string): Promise<void> {
  const photos = await lirePhotosBrouillon(ancienne);
  if (photos.length === 0) return;
  await garderPhotosBrouillon(nouvelle, photos);
  await garderPhotosBrouillon(ancienne, []);
}
