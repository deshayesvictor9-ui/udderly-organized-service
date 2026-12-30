import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const state = { role: "secretaire", acces: { concession_id: "c" } as Record<string, unknown>, visible: true };
  const insert = vi.fn();
  const query = (admin: boolean) => {
    const q = {
      select: () => q,
      in: () => q,
      insert: (rows: unknown) => { insert(rows); return q; },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: admin ? [{ id: "controle" }] : state.visible ? [{ id: "00000000-0000-4000-a000-000000000001", concession_id: "c", ferme_id: "f", last_optitraite_date: "2026-12-31" }] : [], error: null }).then(resolve),
    };
    return q;
  };
  const client = { rpc: async (name: string, args?: { _role: string }) => ({ data: name === "etat_acces" ? state.acces : state.role === args?._role, error: null }), from: () => query(false) };
  return { state, insert, client, admin: { from: () => query(true) } };
});
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.admin }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const q = { middleware: () => q, inputValidator: () => q, handler: (f: (v: unknown) => unknown) => f };
  return q;
} }));
import { supprimerControleOptitraite, validerOptitraite } from "@/lib/optitraite.functions";
const call = (fn: unknown) => (fn as (v: unknown) => Promise<unknown>)({ context: { supabase: db.client, userId: "membre" }, data: { equipementIds: ["00000000-0000-4000-a000-000000000001"], date: "2026-12-30", technicien: "Membre", notes: "" } });
beforeEach(() => { db.state.role = "secretaire"; db.state.acces = { concession_id: "c" }; db.state.visible = true; db.insert.mockClear(); });
describe("Validation Optitraite pour toute l’équipe", () => {
  it.each(["tech", "admin", "secretaire", "conseiller_performance"])("autorise le rôle %s à valider", async (role) => {
    db.state.role = role;
    expect(await call(validerOptitraite)).toEqual({ ok: true });
    expect(db.insert).toHaveBeenCalledWith([expect.objectContaining({ concession_id: "c", check_date: "2026-12-30" })]);
  });
  it.each([
    { concession_id: "c", concession_active: false },
    { concession_id: "c", concession_statut: "en_attente" },
    { concession_id: "c", est_super_admin: true, concession_inspectee_id: "autre" },
    {},
  ])("refuse un accès inactif ou en inspection : %j", async (acces) => {
    db.state.acces = acces;
    expect(await call(validerOptitraite)).toMatchObject({ ok: false });
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("refuse un robot invisible dans la concession", async () => {
    db.state.visible = false;
    expect(await call(validerOptitraite)).toMatchObject({ ok: false });
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("n’accorde pas la suppression au secrétariat", async () => {
    expect(await call(supprimerControleOptitraite)).toMatchObject({ ok: false });
  });
});