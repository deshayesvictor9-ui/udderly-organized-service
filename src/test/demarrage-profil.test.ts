import { beforeEach, describe, expect, it, vi } from "vitest";
const etat = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), demandes: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: etat.rpc, from: etat.from } }));
import { chargerProfil } from "@/lib/donnees";
beforeEach(() => { vi.clearAllMocks(); etat.demandes = []; });
describe("Profil en deux étapes réseau", () => {
 it("attend etat_acces puis lance concession et lecture unique du profil ensemble", async () => {
  let acces!: (v: unknown) => void; let concession!: (v: unknown) => void; let moi!: (v: unknown) => void;
  etat.rpc.mockImplementation(() => new Promise((r) => { acces = r; }));
  etat.from.mockImplementation((table: string) => ({ select: (colonnes: string) => {
   etat.demandes.push(`${table}:${colonnes}`);
   return { eq: () => ({ maybeSingle: () => new Promise((r) => { if (table === "concessions") concession = r; else moi = r; }) }) };
  } }));
  const attente = chargerProfil("victor");
  expect(etat.from).not.toHaveBeenCalled();
  acces({ data: { concession_id: "c", concession_effective_id: "c", concession_nom: "ALDS", nom_complet: "Dorian Hamel", role: "tech" }, error: null });
  // Microtasks only: no elapsed-time assertion, both calls must start before either can finish.
  await Promise.resolve(); await Promise.resolve();
  expect(etat.demandes).toEqual(["concessions:id, name, logo_url, address, phone, secretary_email, alert_min_count, alert_days_window", "profiles:full_name, notification_prompt_shown, voir_valeur_pieces"]);
  moi({ data: { full_name: "Victor Deshayes", notification_prompt_shown: false, voir_valeur_pieces: true }, error: null });
  concession({ data: { id: "c", name: "ALDS" }, error: null });
  const profil = await attente;
  expect(profil?.nomComplet).toBe("Victor Deshayes"); expect(profil?.inviteNotificationsVue).toBe(false); expect(profil?.valeurPieces).toBe(true);
 });
});
