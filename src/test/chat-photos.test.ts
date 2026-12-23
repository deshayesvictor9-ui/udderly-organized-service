import { describe, expect, it } from "vitest";
import { apercuMessage, corpsAvecPhotos, erreurPhotoChat, lireCorpsPhotos, photoDuFil } from "@/lib/chat-photos";

const concession = "11111111-1111-4111-8111-111111111111";
const salon = "22222222-2222-4222-8222-222222222222";
const auteur = "33333333-3333-4333-8333-333333333333";
const photo = `${concession}/${salon}/${auteur}/44444444-4444-4444-8444-444444444444.jpg`;

describe("Photos privées du chat", () => {
  it("conserve les messages existants, même un JSON ordinaire", () => {
    expect(lireCorpsPhotos('Bonjour {"photos":[]}')).toEqual({ texte: 'Bonjour {"photos":[]}', photos: [] });
    expect(corpsAvecPhotos("Bonjour", [])).toBe("Bonjour");
  });
  it("ne traite jamais un texte imitant le format photo comme une pièce jointe", () => {
    const imitation = corpsAvecPhotos("Photo", [photo]);
    expect(lireCorpsPhotos(corpsAvecPhotos(imitation, []))).toEqual({ texte: imitation, photos: [] });
  });
  it("enregistre photos seules ou avec un commentaire et donne un aperçu lisible", () => {
    expect(lireCorpsPhotos(corpsAvecPhotos("Joint cassé", [photo]))).toEqual({ texte: "Joint cassé", photos: [photo] });
    expect(apercuMessage(corpsAvecPhotos("", [photo]))).toBe("📷 1 photo");
    expect(apercuMessage(corpsAvecPhotos("Joint cassé", [photo, photo]))).toBe("📷 2 photos · Joint cassé");
  });
  it("refuse tout chemin d'une autre concession, conversation ou auteur", () => {
    expect(photoDuFil(photo, concession, salon, auteur)).toBe(true);
    expect(photoDuFil(photo, auteur, salon, auteur)).toBe(false);
    expect(photoDuFil(photo, concession, auteur, auteur)).toBe(false);
    expect(photoDuFil(photo, concession, salon, concession)).toBe(false);
    expect(photoDuFil(`${concession}/${salon}/${auteur}/../secret.jpg`, concession, salon, auteur)).toBe(false);
    expect(() => corpsAvecPhotos("", ["https://example.org/photo.jpg"])).toThrow();
  });
  it("limite à trois photos et refuse fichiers vides, trop lourds ou actifs", () => {
    expect(() => corpsAvecPhotos("", [photo, photo, photo, photo])).toThrow();
    expect(erreurPhotoChat({ size: 190_000, type: "image/jpeg" })).toBeNull();
    expect(erreurPhotoChat({ size: 190_000, type: "image/svg+xml" })).not.toBeNull();
    expect(erreurPhotoChat({ size: 4 * 1024 * 1024, type: "image/jpeg" })).not.toBeNull();
    expect(erreurPhotoChat({ size: 0, type: "image/jpeg" })).not.toBeNull();
  });
});