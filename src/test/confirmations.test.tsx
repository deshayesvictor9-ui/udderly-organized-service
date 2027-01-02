import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ marquer: vi.fn().mockResolvedValue(undefined), definir: vi.fn().mockResolvedValue(undefined) }));

vi.mock("@/lib/store", () => ({
  useStore: () => ({
    profil: { id: "victor", nomComplet: "Victor Deshayes", role: "admin", inspection: null },
    equipe: [{ id: "victor", nomComplet: "Victor Deshayes" }],
    concession: { nom: "Concession", adresse: "", telephone: "", emailSecretariat: "secretariat@example.fr" },
    logoUrl: null,
    fermes: [],
    equipements: [],
    astreintesChargees: true,
    astreintes: [{ id: "l1", techId: "victor", technicien: "Victor Deshayes", interventionId: null, ferme: "Ferme", date: "2026-12-28", debut: "18:00", fin: "19:00", minutes: 60, periode: "semaine_hors_horaires", motif: "", envoyee: false }],
    supprimerAstreinte: vi.fn(),
    enregistrerAstreinte: vi.fn(),
    marquerAstreintesEnvoyees: etat.marquer,
  }),
}));
vi.mock("@/lib/agenda", () => ({
  useAgenda: () => ({
    etat: {
      etat: "ok",
      ecriture: true,
      gestion: true,
      alobees: false,
      membres: [],
      creneaux: [
        { ordre: 1, reference: "2026-12-28", techs: [{ id: null, nom: "Paul" }] },
        { ordre: 2, reference: "2026-12-28", techs: [{ id: null, nom: "Andy" }] },
      ],
      surcharges: [],
    },
    charge: true,
    erreur: false,
    recharger: vi.fn(),
    definir: etat.definir,
    remplacer: vi.fn(),
    attribuer: vi.fn(),
  }),
  usePlanningAlobees: () => ({ etat: "non-configure" }),
}));
vi.mock("@/components/relais-astreinte", () => ({ CarteRelais: () => null, CarteTransfert: () => null, useAlerteRelais: () => false }));
vi.mock("@/components/planning-agenda", () => ({
  usePlanningImporte: () => ({ evenements: [], bandeaux: [], dernierImport: null, baseAbsente: false, enEchec: false, present: false }),
  useCreneauxManuels: () => ({ enregistrer: vi.fn(), supprimer: vi.fn() }),
  BoutonImportPdf: () => null,
  InfoDernierImport: () => null,
}));
vi.mock("@/components/agenda-tant-quon-y-est", () => ({ ApercuAgendaTantQuOnYEst: () => null, TantQuOnYEstRendezVous: () => null }));
vi.mock("@/components/page", () => ({ Page: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

import { Agenda } from "@/components/agenda";
import { Route } from "@/routes/_authenticated/astreinte";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T12:00:00+01:00") });
  vi.spyOn(Route, "useSearch").mockReturnValue({} as never);
  vi.spyOn(Route, "useNavigate").mockReturnValue(vi.fn() as never);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Envoi de la feuille d'astreinte", () => {
  it("ne passe « Envoyée » qu'après confirmation", () => {
    const Page = Route.options.component as ComponentType;
    render(<Page />);
    const envoyer = () => fireEvent.click(screen.getByRole("link", { name: "Envoyer au secrétariat" }));
    envoyer();
    expect(etat.marquer).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Non, pas encore" }));
    expect(etat.marquer).not.toHaveBeenCalled();
    envoyer();
    fireEvent.click(screen.getByRole("button", { name: "Oui, marquer comme envoyée" }));
    expect(etat.marquer).toHaveBeenCalledWith(["l1"]);
  });
});

describe("Changement du roulement d'astreinte", () => {
  it("montre les gardes modifiées avant d'enregistrer, et applique à partir de la date choisie", () => {
    render(<Agenda vue="astreintes" semaine="2026-12-28" tech={null} depuis={null} regler={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Planning des tours/ }));
    fireEvent.click(within(screen.getByRole("region", { name: "Roulement" })).getByRole("button", { name: "Modifier" }));
    fireEvent.click(screen.getByRole("button", { name: "Retirer la semaine 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(etat.definir).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Gardes modifiées" })).toHaveTextContent("Andy → Paul");
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(etat.definir).toHaveBeenCalledWith("2026-12-28", [[{ id: null, nom: "Paul" }]], "2027-01-04");
  });
});
