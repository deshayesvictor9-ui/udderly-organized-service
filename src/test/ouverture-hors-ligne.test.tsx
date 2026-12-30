// Ouverture sans réseau : le technicien retrouve ses fermes et ses rapports récents gardés sur le téléphone.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profil } from "@/lib/traite";
import { fauxIndexedDB } from "./faux-indexeddb";

const etat = vi.hoisted(() => ({ profil: vi.fn(), fermes: vi.fn(), equipements: vi.fn(), interventions: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: session } } }));
const jeton = (dansSecondes: number) => ({ data: { session: { expires_at: Math.floor(Date.now() / 1000) + dansSecondes } } });
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/donnees", () => ({ chargerProfil: etat.profil, chargerFermes: etat.fermes, chargerEquipements: etat.equipements, chargerInterventions: etat.interventions, chargerCatalogue: async () => [], chargerInterventionsAnciennes: async () => [], chargerDocs: async () => [], chargerRappels: async () => [], chargerAstreintes: async () => [], chargerEquipe: async () => [] }));
for (const module of ["catalogue", "fermes-import", "rappels-source", "astreinte", "equipements", "conseil", "suppressions", "interventions", "optitraite", "preventifs", "agenda-tant-quon-y-est", "facturation"]) {
  vi.doMock(`@/lib/${module}.functions`, () => new Proxy({}, { get: (_c, nom) => (nom === "then" ? undefined : vi.fn()), has: () => true }));
}

const profil: Profil = { id: "victor", nomComplet: "Victor", role: "tech", concessionId: "c", concessionNom: "ALDS", concession: { id: "c", nom: "ALDS", logoChemin: "", adresse: "", telephone: "", emailSecretariat: "", alerteMin: 2, alerteJours: 90 }, superAdmin: false, suspendue: false, inspection: null, inviteNotificationsVue: true };
const panne = () => Promise.reject(new Error("TypeError: Failed to fetch"));
let qc: QueryClient;

async function ouvrir() {
  const { StoreProvider, useStore } = await import("@/lib/store");
  function Ecran() {
    const s = useStore();
    return (
      <>
        <h1>{s.fermes.map((f) => f.nom).join()}</h1>
        <p>{s.interventions.length} rapports</p>
        <p>{s.nonAJour ? "Données non à jour" : "À jour"}</p>
      </>
    );
  }
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><StoreProvider userId="victor" onDeconnexion={() => {}}><Ecran /></StoreProvider></QueryClientProvider>);
}
let faux: ReturnType<typeof fauxIndexedDB>;

beforeEach(() => {
  session.mockResolvedValue(jeton(3600));
  faux = fauxIndexedDB();
  vi.stubGlobal("indexedDB", faux.indexedDB);
  etat.profil.mockResolvedValue(profil);
  etat.fermes.mockResolvedValue([{ id: "f", nom: "GAEC des Prés" }]);
  etat.equipements.mockResolvedValue([]);
  etat.interventions.mockResolvedValue([{ id: "i", date: "2999-01-01", saisiCodial: true }]);
});
afterEach(() => { cleanup(); qc.clear(); vi.unstubAllGlobals(); });

describe("ouverture sans réseau", () => {
  it("garde le socle après une lecture réussie puis le rouvre sans réseau", async () => {
    await ouvrir();
    await screen.findByText("À jour");
    await waitFor(() => expect(faux.donnees.has("victor:interventions")).toBe(true));
    cleanup();
    qc.clear();
    for (const lecture of Object.values(etat)) lecture.mockImplementation(panne);
    await ouvrir();
    await screen.findByRole("heading", { name: "GAEC des Prés" });
    expect(screen.getByText("1 rapports")).toBeVisible();
    expect(screen.getByText("Données non à jour")).toBeVisible();
  });

  const copie = () => {
    faux.donnees.set("victor:profil", profil);
    faux.donnees.set("victor:fermes", [{ id: "f", nom: "GAEC des Prés" }]);
    faux.donnees.set("victor:equipements", []);
  };

  it("un accès refusé après une réouverture sans réseau efface la copie et ce qui en est affiché", async () => {
    copie();
    for (const lecture of Object.values(etat)) lecture.mockImplementation(panne);
    await ouvrir();
    await screen.findByRole("heading", { name: "GAEC des Prés" });
    for (const lecture of Object.values(etat)) lecture.mockRejectedValue(new Error("permission denied for function etat_acces"));
    await qc.refetchQueries();
    await screen.findByRole("alert");
    expect(screen.queryByText("GAEC des Prés")).not.toBeInTheDocument();
    await waitFor(() => expect(faux.donnees.size).toBe(0));
  });

  it("un refus faute de jeton renouvelé (réseau faible) ne détruit pas la copie", async () => {
    copie();
    session.mockResolvedValue({ data: { session: null } });
    etat.profil.mockRejectedValue(new Error("permission denied for function etat_acces"));
    await ouvrir();
    await screen.findByRole("alert");
    await new Promise((r) => setTimeout(r, 50));
    expect(faux.donnees.size).toBe(3);
  });

  it("un refus du serveur ne rouvre rien depuis le téléphone, et un accès suspendu efface la copie", async () => {
    copie();
    etat.profil.mockRejectedValue(new Error("permission denied"));
    await ouvrir();
    await screen.findByRole("alert");
    expect(screen.queryByText("GAEC des Prés")).not.toBeInTheDocument();
    await waitFor(() => expect(faux.donnees.size).toBe(0));
    cleanup();
    copie();
    etat.profil.mockResolvedValue({ ...profil, suspendue: true });
    await ouvrir();
    await screen.findByText("Accès suspendu");
    await waitFor(() => expect(faux.donnees.size).toBe(0));
  });
});
