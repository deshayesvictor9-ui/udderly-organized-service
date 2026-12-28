import { beforeEach, describe, it, expect, vi } from "vitest";
const state = vi.hoisted(() => ({
  calls: [] as { nom: string; args: Record<string, unknown> }[],
  claim: null as Record<string, unknown> | null,
  fail: false,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      state.calls.push({ nom, args });
      return {
        abortSignal: async () => ({
          error: null,
          data: nom === "ia_file_claim" ? state.claim : true,
        }),
      };
    },
  },
}));
vi.mock("@/lib/documents.server", () => ({
  prefixeDe: async () => "a/",
  accesDocuments: async () => null,
}));
vi.mock("@/lib/r2.server", () => ({
  configurationR2: () => ({}),
  listerR2: async () => ({ fichiers: [] }),
}));
vi.mock("@/lib/indexation.server", () => ({
  BaseIndexAbsente: class extends Error {},
  TAILLE_PDF_MAX: 160 * 1024 * 1024,
  ouvrirPdf: async () => {
    if (state.fail) throw new Error("PDF abîmé");
    return { pages: 50, texte: async (n: number) => `Page ${n}`, fermer: async () => {} };
  },
}));
import { traiterTranche, accesFile } from "@/lib/indexation-file.server";
beforeEach(() => {
  state.calls = [];
  state.fail = false;
  state.claim = {
    id: "pdf-a",
    concession_id: "A",
    lease_token: "verrou",
    r2_key: "a/doc.pdf",
    taille_octets: 100,
    etag_r2: "v1",
    derniere_page_traitee: 25,
  };
});
describe("Worker PDF", () => {
  it("refuse un non-administrateur avant tout accès à la file", async () => {
    await expect(accesFile({} as never, "tech")).rejects.toThrow("Réservé aux administrateurs.");
    expect(state.calls).toHaveLength(0);
  });
  it("reprend à la dernière page sans aucune suppression des textes publiés", async () => {
    await traiterTranche("A", "pdf-a");
    const save = state.calls.find((c) => c.nom === "ia_file_save");
    expect(save?.args).toMatchObject({
      p_concession: "A",
      p_id: "pdf-a",
      p_token: "verrou",
      p_pages: 50,
    });
    const pages = save?.args["p_lignes"] as { page: number }[];
    expect(pages[0]?.page).toBe(26);
    expect(pages.at(-1)?.page).toBe(50);
    expect(state.calls.map((c) => c.nom)).toEqual(["ia_file_claim", "ia_file_save"]);
  });
  it("ne lit jamais un PDF dont la concession ne correspond pas", async () => {
    state.claim!["concession_id"] = "B";
    await traiterTranche("A", "pdf-a");
    expect(state.calls.some((c) => c.nom === "ia_file_save")).toBe(false);
    expect(state.calls.find((c) => c.nom === "ia_file_fail")?.args).toMatchObject({
      p_concession: "A",
      p_id: "pdf-a",
    });
  });
  it("refuse un PDF hors du préfixe de la concession", async () => {
    state.claim!["r2_key"] = "b/secret.pdf";
    await traiterTranche("A", "pdf-a");
    expect(state.calls.some((c) => c.nom === "ia_file_save")).toBe(false);
  });
  it("enregistre un échec sans affecter un autre document", async () => {
    state.fail = true;
    expect(await traiterTranche("A", "pdf-a")).toBe("suite");
    expect(state.calls.find((c) => c.nom === "ia_file_fail")?.args).toEqual({
      p_concession: "A",
      p_id: "pdf-a",
      p_token: "verrou",
      p_message: "PDF abîmé",
    });
    expect(state.calls.every((c) => !c.args["p_id"] || c.args["p_id"] === "pdf-a")).toBe(true);
  });
});
