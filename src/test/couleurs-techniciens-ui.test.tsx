import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({
  superAdmin: true,
  choisir: vi.fn(async () => ({ ok: true as const })),
}));

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    profil: { id: "super", concessionId: "concession", superAdmin: etat.superAdmin },
    equipe: [
      { id: "t1", role: "tech" },
      { id: "t2", role: "secretaire" },
      { id: "t3", role: "admin" },
    ],
  }),
}));
vi.mock("@/lib/a-faire", () => ({
  useAFaire: () => ({
    charge: true,
    disponible: true,
    couleurs: { t1: "#004B93", t2: "#059669", t3: "#D97706" },
    equipe: [
      { id: "t1", nom: "Victor Deshayes", couleur: null },
      { id: "t2", nom: "Sophie Bureau", couleur: null },
      { id: "t3", nom: "Administrateur", couleur: null },
    ],
  }),
}));
vi.mock("@/lib/a-faire.functions", () => ({ choisirCouleurTechnicien: {} }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => etat.choisir }));

import { CouleursTechniciensSuperAdmin } from "@/components/couleur-liste";

function afficher() {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <CouleursTechniciensSuperAdmin />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  etat.superAdmin = true;
  etat.choisir.mockClear();
});
afterEach(cleanup);

describe("réglage des couleurs des techniciens", () => {
  it("n'apparaît pas pour un autre compte", () => {
    etat.superAdmin = false;
    afficher();
    expect(screen.queryByRole("region", { name: "Couleurs des techniciens" })).not.toBeInTheDocument();
    expect(etat.choisir).not.toHaveBeenCalled();
  });

  it("n'affiche que les techniciens et enregistre la couleur choisie", async () => {
    afficher();
    expect(screen.getByRole("region", { name: "Couleurs des techniciens" })).toBeVisible();
    expect(screen.getByText("Victor Deshayes")).toBeVisible();
    expect(screen.queryByText("Sophie Bureau")).not.toBeInTheDocument();
    expect(screen.queryByText("Administrateur")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Victor Deshayes : Fuchsia" }));
    await waitFor(() => expect(etat.choisir).toHaveBeenCalledWith({ data: { technicienId: "t1", couleur: "#C026D3" } }));
  });
});
