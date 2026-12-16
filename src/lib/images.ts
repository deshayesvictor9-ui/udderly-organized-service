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

export function enDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onerror = () => reject(lecteur.error);
    lecteur.onload = () => resolve(String(lecteur.result));
    lecteur.readAsDataURL(blob);
  });
}
