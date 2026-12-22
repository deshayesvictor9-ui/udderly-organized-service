import { dimensionsPhoto, PHOTO_QUALITE, photoIntacte } from "./traite";

// Outils image du navigateur : préparation du logo avant envoi et lecture pour le PDF.

/** Redessine une image en PNG, réduite à `cote` pixels au plus, pour un envoi léger et lisible partout. */
export async function imageEnPng(fichier: Blob, cote = 600): Promise<Blob> {
  const url = URL.createObjectURL(fichier);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image illisible"));
      img.src = url;
    });
    const echelle = Math.min(1, cote / Math.max(image.naturalWidth, image.naturalHeight, 1));
    const toile = document.createElement("canvas");
    toile.width = Math.max(1, Math.round(image.naturalWidth * echelle));
    toile.height = Math.max(1, Math.round(image.naturalHeight * echelle));
    const dessin = toile.getContext("2d");
    if (!dessin) throw new Error("dessin indisponible");
    dessin.drawImage(image, 0, 0, toile.width, toile.height);
    return await new Promise<Blob>((resolve, reject) =>
      toile.toBlob((b) => (b ? resolve(b) : reject(new Error("conversion impossible"))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Redessine une photo en JPEG qualité 0,75, plus grande dimension à 1280 px au plus (proportions et orientation du téléphone respectées). */
export async function compresserPhoto(fichier: Blob): Promise<Blob> {
  const url = URL.createObjectURL(fichier);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image illisible"));
      img.src = url;
    });
    const { largeur, hauteur } = dimensionsPhoto(image.naturalWidth, image.naturalHeight);
    const toile = document.createElement("canvas");
    toile.width = largeur;
    toile.height = hauteur;
    const dessin = toile.getContext("2d");
    if (!dessin) throw new Error("dessin indisponible");
    // Fond blanc : une image transparente ne devient pas noire en JPEG.
    dessin.fillStyle = "#fff";
    dessin.fillRect(0, 0, largeur, hauteur);
    dessin.drawImage(image, 0, 0, largeur, hauteur);
    return await new Promise<Blob>((resolve, reject) =>
      toile.toBlob((b) => (b ? resolve(b) : reject(new Error("conversion impossible"))), "image/jpeg", PHOTO_QUALITE),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Allège une photo avant le brouillon hors ligne et avant l'envoi : une photo JPEG déjà légère est gardée telle quelle,
 * les autres sont redessinées ; un format illisible par le navigateur rend le fichier d'origine, sans jamais bloquer.
 */
export async function preparerPhoto(fichier: Blob): Promise<Blob> {
  if (photoIntacte(fichier.size, fichier.type)) return fichier;
  try {
    const allegee = await compresserPhoto(fichier);
    // Un JPEG déjà bien compressé peut ressortir plus lourd : l'original est alors le meilleur choix.
    return fichier.type === "image/jpeg" && allegee.size >= fichier.size ? fichier : allegee;
  } catch {
    return fichier;
  }
}

export function enDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onerror = () => reject(lecteur.error);
    lecteur.onload = () => resolve(String(lecteur.result));
    lecteur.readAsDataURL(blob);
  });
}
