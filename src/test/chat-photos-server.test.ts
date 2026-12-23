import { beforeEach, describe, expect, it, vi } from "vitest";
const stockage = vi.hoisted(() => ({ info: vi.fn(), createSignedUploadUrl: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { storage: { from: () => stockage } } }));
import { verifierPhotos, autoriserPhoto } from "@/lib/chat.server";
const concession = "11111111-1111-4111-8111-111111111111";
const salon = "22222222-2222-4222-8222-222222222222";
const auteur = "33333333-3333-4333-8333-333333333333";
const photo = `${concession}/${salon}/${auteur}/44444444-4444-4444-8444-444444444444.jpg`;
beforeEach(() => vi.clearAllMocks());
describe("Contrôles serveur des photos", () => {
  it("refuse un chemin étranger avant de consulter le stockage", async () => {
    expect(await verifierPhotos(concession, auteur, auteur, [photo])).toBe(false);
    expect(stockage.info).not.toHaveBeenCalled();
  });
  it("exige une photo déjà transférée et conforme, pas seulement un chemin", async () => {
    stockage.info.mockResolvedValueOnce({ data: null, error: { message: "absente" } });
    expect(await verifierPhotos(concession, salon, auteur, [photo])).toBe(false);
    stockage.info.mockResolvedValueOnce({ data: { size: 150_000, contentType: "image/jpeg" }, error: null });
    expect(await verifierPhotos(concession, salon, auteur, [photo])).toBe(true);
    stockage.info.mockResolvedValueOnce({ data: { size: 150_000, contentType: "text/html" }, error: null });
    expect(await verifierPhotos(concession, salon, auteur, [photo])).toBe(false);
  });
  it("crée une autorisation limitée à un fichier du fil et de l'auteur", async () => {
    stockage.createSignedUploadUrl.mockResolvedValue({ data: { token: "test-token" }, error: null });
    const r = await autoriserPhoto(concession, salon, auteur, "image/jpeg");
    expect(r.chemin).toMatch(new RegExp(`^${concession}/${salon}/${auteur}/[0-9a-f-]+\\.jpg$`));
    expect(stockage.createSignedUploadUrl).toHaveBeenCalledWith(r.chemin);
  });
});