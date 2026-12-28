import { describe, expect, it, vi } from "vitest";
import { peutLireSupport } from "@/lib/support-regles";
import { supportAutorise } from "@/lib/support.server";
import type { SupabaseClient } from "@supabase/supabase-js";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: vi.fn() } }));
describe("contact strictement privé avec le Super-Admin", () => {
  it("autorise le propriétaire", () =>
    expect(peutLireSupport("victor", "victor", false)).toBe(true));
  it("refuse tout collègue, même admin de la même concession", () =>
    expect(peutLireSupport("victor", "admin", false)).toBe(false));
  it("autorise le Super-Admin quelle que soit la concession", () =>
    expect(peutLireSupport("victor", "super", true)).toBe(true));
  it("refuse aussi côté serveur une ligne qui ne devrait pas être visible", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi
        .fn()
        .mockResolvedValue({
          data: { id: "fil", user_id: "autre", concession_id: "concession" },
          error: null,
        }),
    };
    const c = {
      from: () => query,
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
    } as unknown as SupabaseClient;
    expect(await supportAutorise(c, "moi", "fil")).toBeNull();
  });
  it("la table absente n'empêche pas les conversations existantes", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST205" } }),
    };
    const c = { from: () => query } as unknown as SupabaseClient;
    expect(await supportAutorise(c, "moi", "fil")).toBeNull();
  });
});
