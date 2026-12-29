import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BandeauMiseAJour } from "@/components/bandeau-mise-a-jour";
import { mettreAJour, surveillerRechargement } from "@/lib/nouvelle-version";

const enLigne = (version: string) => vi.fn().mockImplementation(async () => new Response(JSON.stringify({ version })));
const revenir = () => document.dispatchEvent(new Event("visibilitychange"));
const annonce = "Une nouvelle version de Lait's Track est disponible";

describe("Nouvelle version disponible", () => {
  beforeEach(() => vi.stubGlobal("fetch", enLigne("v2")));
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("le bandeau apparaît au retour sur l'application quand la version publiée a changé", async () => {
    render(<BandeauMiseAJour version="v1" />);
    expect(screen.queryByText(annonce)).not.toBeInTheDocument();
    revenir();
    expect(await screen.findByText(annonce)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mettre à jour" })).toBeEnabled();
  });

  it("aucun bandeau quand la version est la même", async () => {
    render(<BandeauMiseAJour version="v2" />);
    revenir();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByText(annonce)).not.toBeInTheDocument();
  });

  it("ne recharge pas tant qu'une saisie n'est pas à l'abri, et dit pourquoi", async () => {
    const retirer = surveillerRechargement(async () => ({ ok: false, motif: "Brouillon non enregistré." }));
    render(<BandeauMiseAJour version="v1" />);
    revenir();
    fireEvent.click(await screen.findByRole("button", { name: "Mettre à jour" }));
    expect(await screen.findByText("Brouillon non enregistré.")).toBeInTheDocument();
    const recharger = vi.fn();
    expect(await mettreAJour(recharger)).toBe("Brouillon non enregistré.");
    expect(recharger).not.toHaveBeenCalled();
    retirer();
  });

  it("ne recharge jamais sans réseau : l'application ne se rouvrirait pas", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const recharger = vi.fn();
    expect(await mettreAJour(recharger)).toMatch(/réseau/);
    expect(recharger).not.toHaveBeenCalled();
  });
});
