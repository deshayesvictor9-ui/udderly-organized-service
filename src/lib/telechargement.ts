export function telechargerBlob(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Sur téléphone, ouvre la feuille de partage (mail, WhatsApp, Fichiers…) ; sinon télécharge. */
export async function remettreFichier(blob: Blob, nom: string) {
  const fichier = new File([blob], nom, { type: blob.type });
  const tactile = matchMedia("(pointer: coarse)").matches;
  if (tactile && navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: nom });
      return;
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  telechargerBlob(blob, nom);
}
