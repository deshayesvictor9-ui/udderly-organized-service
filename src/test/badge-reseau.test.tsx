import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BadgeReseau } from "@/components/compresseurs";

const connexion = vi.hoisted(() => ({
  etat: "en-ligne",
  enAttente: [] as unknown[],
  synchroniser: vi.fn(),
}));
vi.mock("@/lib/file-attente", () => ({ useFileAttente: () => connexion }));
afterEach(() => { cleanup(); connexion.etat = "en-ligne"; });

describe("Indicateur de connexion", () => {
  it.each([false, true])("masque En ligne avec complet=%s", (complet) => {
    render(<BadgeReseau complet={complet} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("conserve l'alerte Hors ligne", () => {
    connexion.etat = "hors-ligne";
    render(<BadgeReseau />);
    expect(screen.getByRole("button", { name: "État de la connexion : Hors ligne" })).toBeTruthy();
  });
});