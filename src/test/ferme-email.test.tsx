import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ferme } from "@/lib/traite";

const { enregistrer, update, single } = vi.hoisted(() => ({ enregistrer: vi.fn().mockResolvedValue("f1"), update: vi.fn(), single: vi.fn().mockResolvedValue({ data: { id: "f1" }, error: null }) }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ enregistrerFerme: enregistrer }) }));
vi.mock("@/components/optitraite", () => ({ useEcritureOptitraite: () => false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ update }) } }));
import { FermeDialog } from "@/components/fiche-dialogs";
import { enregistrerFerme, type SaisieFerme } from "@/lib/donnees";

const ferme: Ferme = { id: "f1", nom: "Ferme test", commune: "Vire", telephone: "", noteAcces: "Note à conserver", adresse: "", telephone2: "", codePortail: "", portesIntelligentes: 0, options: [], email: "avant@example.fr", secteur: "", intervalleCompresseur: 1, dernierCompresseur: null, notesCompresseur: "", dernierEntretien: null, prochainEntretien: null, dernierKit: null, prochainKit: null, notesEntretien: "" };
const saisie: SaisieFerme = { ...ferme };

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Adresse d'envoi sur la fiche ferme", () => {
  it("préremplit l'adresse et transmet sa modification sans changer les notes", async () => {
    render(<FermeDialog open onOpenChange={() => {}} ferme={ferme} />);
    expect(screen.getByLabelText("E-mail d'envoi du rapport")).toHaveValue("avant@example.fr");
    fireEvent.change(screen.getByLabelText("E-mail d'envoi du rapport"), { target: { value: "apres@example.fr" } });
    fireEvent.click(screen.getByRole("button", { name: /^Enregistrer$/ }));
    await waitFor(() => expect(enregistrer).toHaveBeenCalledWith(expect.objectContaining({ id: "f1", email: "apres@example.fr", noteAcces: "Note à conserver" })));
  });

  it.each([" apres@example.fr ", "", undefined])("écrit l'adresse dans le vrai champ email, ou la conserve si absente (%s)", async (email) => {
    update.mockReturnValue({ eq: () => ({ select: () => ({ single }) }) });
    const { email: _email, ...sansEmail } = saisie;
    await enregistrerFerme({ ...sansEmail, ...(email !== undefined ? { email } : {}) });
    const valeurs = update.mock.calls[0]?.[0];
    expect(valeurs).toEqual(expect.objectContaining({ access_notes: "Note à conserver" }));
    if (email === undefined) expect(valeurs).not.toHaveProperty("email");
    else expect(valeurs).toHaveProperty("email", email.trim());
    expect(valeurs).not.toHaveProperty("last_maintenance_date");
  });
});