// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: base }));

import { chargerSalons } from "@/lib/chat.server";

const ligne = { salon_id: "g", type: "general", autre_id: null, autre_nom: null, dernier_corps: "Salut", dernier_date: "2026-12-29T08:00:00+00:00", dernier_auteur_id: "paul", dernier_auteur_nom: "Paul", non_lus: 2 };

describe("liste des conversations", () => {
  beforeEach(() => vi.resetAllMocks());

  it("tient en une seule requête quand la fonction SQL est installée", async () => {
    base.rpc.mockResolvedValue({ data: [ligne, { ...ligne, salon_id: "d", type: "direct", autre_id: "ancien", dernier_date: null, dernier_auteur_id: null, non_lus: 0 }], error: null });
    const salons = await chargerSalons({ concessionId: "c1", peutTechniciens: false }, "moi", { g: "2026-12-01T00:00:00Z", d: "n'importe quoi" });
    expect(base.rpc).toHaveBeenCalledTimes(1);
    expect(base.from).not.toHaveBeenCalled();
    // Une date illisible n'est jamais envoyée à la base.
    expect(base.rpc.mock.calls[0]?.[1]).toMatchObject({ p_user_id: "moi", p_concession_id: "c1", p_techniciens: false, p_lus: { g: "2026-12-01T00:00:00Z" } });
    expect(salons).toEqual([
      { id: "g", type: "general", autreId: null, titre: "Chat Général", dernier: { corps: "Salut", date: ligne.dernier_date, auteurId: "paul", auteurNom: "Paul" }, nonLus: 2 },
      { id: "d", type: "direct", autreId: "ancien", titre: "Ancien membre", dernier: null, nonLus: 0 },
    ]);
  });

  it("une erreur de la base n'est pas prise pour une fonction absente", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    base.rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "délai dépassé" } });
    await expect(chargerSalons({ concessionId: "c1", peutTechniciens: false }, "moi", {})).rejects.toThrow("chat_indisponible");
    expect(base.from).not.toHaveBeenCalled();
  });
});
