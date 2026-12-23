import { z } from "zod";

export const BUCKET_CHAT_PHOTOS = "chat-photos";
export const MAX_PHOTOS_CHAT = 3;
export const MAX_POIDS_CHAT = 3 * 1024 * 1024;
export const TYPES_PHOTOS_CHAT = ["image/jpeg", "image/png", "image/webp"] as const;
const MARQUE = "[laits-track:photos:v1]";
const chemin = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/);
export const schemaPhotosChat = z.array(chemin).max(MAX_PHOTOS_CHAT);
const schemaCorps = z.object({ texte: z.string().max(4000), photos: schemaPhotosChat });

export function corpsAvecPhotos(texte: string, photos: string[]): string {
  // Un texte qui ressemble à notre format reste du texte, jamais une instruction pour signer un fichier.
  return photos.length || texte.startsWith(MARQUE) ? MARQUE + JSON.stringify(schemaCorps.parse({ texte, photos })) : texte;
}

export function lireCorpsPhotos(corps: string): { texte: string; photos: string[] } {
  if (corps.startsWith(MARQUE)) {
    try {
      const r = schemaCorps.safeParse(JSON.parse(corps.slice(MARQUE.length)));
      if (r.success) return r.data;
    } catch { /* Un ancien message texte reste du texte. */ }
  }
  return { texte: corps, photos: [] };
}

export function apercuMessage(corps: string): string {
  const r = lireCorpsPhotos(corps);
  return (r.photos.length ? `📷 ${r.photos.length} photo${r.photos.length > 1 ? "s" : ""}${r.texte ? ` · ${r.texte}` : ""}` : r.texte).slice(0, 140);
}

export function photoDuFil(cheminPhoto: string, concessionId: string, salonId: string, auteurId: string): boolean {
  return chemin.safeParse(cheminPhoto).success && cheminPhoto.startsWith(`${concessionId}/${salonId}/${auteurId}/`);
}

export function erreurPhotoChat(photo: { size: number; type: string }): string | null {
  if (!TYPES_PHOTOS_CHAT.some((t) => t === photo.type)) return "Cette photo n'est pas lisible. Choisissez une image JPEG, PNG ou WebP.";
  if (photo.size === 0 || photo.size > MAX_POIDS_CHAT) return "Cette photo dépasse 3 Mo après compression. Choisissez une photo plus légère.";
  return null;
}