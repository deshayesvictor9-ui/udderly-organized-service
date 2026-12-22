import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ gps: null as string | null, regler: vi.fn() }));
vi.mock("@/lib/preferences", () => ({ usePreferences: () => ({ preferences: { gps: etat.gps }, regler: etat.regler }) }));

import { BoutonYAller } from "@/components/y-aller";
import type { Ferme } from "@/lib/traite";

afterEach(() => {
  cleanup();
  etat.gps = null;
  etat.regler.mockClear();
});

const ferme = { id: "f1", nom: "GAEC du Pré", commune: "Vitré", adresse: "" } as Ferme;

describe("Bouton « Y aller »", () => {
  it("demande l'application GPS la première fois et retient la réponse", () => {
    render(<BoutonYAller ferme={ferme} />);
    fireEvent.click(screen.getByRole("button", { name: "Y aller — GAEC du Pré" }));
    expect(screen.getByText("Quelle application GPS ?")).toBeInTheDocument();
    const waze = screen.getByRole("link", { name: "Waze" });
    expect(waze).toHaveAttribute("href", "https://waze.com/ul?q=GAEC%20du%20Pr%C3%A9%20Vitr%C3%A9&navigate=yes");
    fireEvent.click(waze);
    expect(etat.regler).toHaveBeenCalledWith({ gps: "waze" });
  });

  it("ouvre directement l'application choisie ensuite", () => {
    etat.gps = "plans";
    render(<BoutonYAller ferme={ferme} />);
    expect(screen.getByRole("link", { name: "Y aller — GAEC du Pré" })).toHaveAttribute("href", "https://maps.apple.com/?daddr=GAEC%20du%20Pr%C3%A9%20Vitr%C3%A9");
    expect(screen.queryByRole("button", { name: "Y aller — GAEC du Pré" })).not.toBeInTheDocument();
  });
});
