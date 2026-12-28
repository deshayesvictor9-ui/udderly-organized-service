import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertePreventif } from "@/components/tant-que-tu-y-es";
import { avecBlocTantQuOnYEst, estEvenementPreventif, fermesDesignees, planifierEvenement, synchroniserAgenda, type DonneesConcession, type EvenementAgenda } from "@/lib/agenda-tant-quon-y-est";

afterEach(cleanup);

const C = "conc-a";
const FERMES = [
  { id: "f1", nom: "GAEC DE LA PRÉ FLEURIE", concessionId: C },
  { id: "f2", nom: "GAEC DUPONT", concessionId: C },
  { id: "f3", nom: "EARL DUPONT", concessionId: C },
  { id: "f4", nom: "SCEA LE BRETON", concessionId: C },
  { id: "autre", nom: "GAEC VOISIN", concessionId: "conc-b" },
];
const DONNEES: DonneesConcession = {
  concessionId: C,
  fermes: FERMES,
  equipements: [
    { id: "r1", fermeId: "f1", nom: "VMS 1", concessionId: C },
    { id: "r4", fermeId: "f4", nom: "VMS 1", concessionId: C },
    { id: "rb", fermeId: "autre", nom: "VMS 1", concessionId: "conc-b" },
  ],
  rappels: [
    { id: "a", equipementId: "r1", description: "Changer le joint\nvérin bras", auteur: "Paul", date: "2026-12-01", concessionId: C },
    { id: "b", equipementId: "r1", description: "Graisser la porte", auteur: "Paul", date: "2026-12-02", concessionId: C },
    { id: "x", equipementId: "rb", description: "Secret du voisin", auteur: "Zoé", date: "2026-12-01", concessionId: "conc-b" },
  ],
};
const BLOC = "--- TANT QU'ON Y EST ---\n• VMS 1 : Changer le joint vérin bras\n• VMS 1 : Graisser la porte\n-------------------------";
const evenement = (titre: string, description = ""): EvenementAgenda => ({ id: "e1", titre, description });
const plan = (titre: string, description = "", donnees = DONNEES) => planifierEvenement(evenement(titre, description), donnees);

describe("rendez-vous préventif et ferme", () => {
  it("reconnaît les mots préventif, preventif, prev., prev et entretien, en titre ou en description", () => {
    for (const titre of ["PRÉVENTIF GAEC X", "preventif x", "Prev. x", "prév x", "Entretien x"]) expect(estEvenementPreventif(titre), titre).toBe(true);
    expect(estEvenementPreventif("Visite", "entretien annuel")).toBe(true);
    for (const titre of ["Dépannage x", "Prévu chez x", "Prévot"]) expect(estEvenementPreventif(titre), titre).toBe(false);
    expect(plan("Dépannage Le Breton").statut).toBe("ignore");
  });

  it("trouve la ferme sans tenir compte de la casse, des accents ni de la forme juridique", () => {
    expect(plan("preventif pre fleurie")).toMatchObject({ statut: "ferme", ferme: { id: "f1" } });
    expect(plan("Prev. G.A.E.C. de la Pré-Fleurie")).toMatchObject({ statut: "ferme", ferme: { id: "f1" } });
    expect(plan("entretien Lebreton")).toMatchObject({ statut: "ferme", ferme: { id: "f4" } });
    expect(fermesDesignees("préventif EARL Dupont", FERMES).map((f) => f.id)).toEqual(["f3"]);
  });

  it("ne devine rien : aucune ferme, ou plusieurs fermes possibles", () => {
    expect(plan("Préventif Martin")).toEqual({ statut: "sans-ferme" });
    const double = plan("Préventif Dupont");
    expect(double).toMatchObject({ statut: "ambigu" });
    expect(double.statut === "ambigu" && double.candidates.map((c) => c.id)).toEqual(["f2", "f3"]);
    expect(plan("Préventif Le Breton puis Pré Fleurie").statut).toBe("ambigu");
  });
});

describe("bloc « Tant qu'on y est » dans la description", () => {
  const TEXTE = "Appeler avant de passer.\nCode portail 1234";

  it("s'ajoute après le texte existant, sans le modifier", () => {
    expect(plan("Préventif Pré Fleurie", TEXTE)).toMatchObject({ change: true, description: `${TEXTE}\n\n${BLOC}` });
  });

  it("est remplacé sans doublon à chaque synchro, en gardant le texte autour", () => {
    const une = avecBlocTantQuOnYEst(TEXTE, ["VMS 1 : ancien point"]) + "\n\nÀ facturer";
    const deux = plan("Préventif Pré Fleurie", une);
    expect(deux).toMatchObject({ description: `${TEXTE}\n\n${BLOC}\n\nÀ facturer` });
    expect(plan("Préventif Pré Fleurie", `${TEXTE}\n\n${BLOC}\n\nÀ facturer`)).toMatchObject({ change: false });
  });

  it("garde une ligne écrite à la main dans le bloc, et le texte si la ligne de fin a été effacée", () => {
    const retouche = "--- TANT QU'ON Y EST ---\n• vieux\nprendre l'échelle\n-------------------------";
    expect(avecBlocTantQuOnYEst(retouche, ["neuf"])).toBe("--- TANT QU'ON Y EST ---\n• neuf\n-------------------------\nprendre l'échelle");
    const tronque = "--- TANT QU'ON Y EST ---\n• vieux\nNote du technicien";
    expect(avecBlocTantQuOnYEst(tronque, [])).toBe("Note du technicien");
  });

  it("disparaît proprement quand tout est clôturé", () => {
    const rempli = `${TEXTE}\n\n${BLOC}`;
    expect(plan("Préventif Pré Fleurie", rempli, { ...DONNEES, rappels: [] })).toMatchObject({ description: TEXTE, change: true });
    expect(avecBlocTantQuOnYEst(BLOC, [])).toBe("");
  });
});

describe("cloisonnement et synchro", () => {
  it("n'utilise jamais une ferme ni un rappel d'une autre concession", () => {
    expect(plan("Préventif GAEC Voisin")).toEqual({ statut: "sans-ferme" });
    // Même un rappel étranger épinglé sur un robot de la ferme n'entre pas dans la description.
    const piege = { ...DONNEES, rappels: [{ id: "y", equipementId: "r1", description: "Secret du voisin", auteur: "Zoé", date: "2026-12-01", concessionId: "conc-b" }] };
    expect(plan("Préventif Pré Fleurie", "", piege)).toMatchObject({ points: [], description: "" });
  });

  it("n'écrit que les préventifs certains dont la description change", async () => {
    const ecrit = vi.fn(async () => {});
    const agenda = {
      lire: async () => [
        { id: "ok", titre: "Préventif Pré Fleurie", description: "" },
        { id: "deja", titre: "Préventif Pré Fleurie", description: BLOC },
        { id: "flou", titre: "Préventif Dupont", description: "" },
        { id: "autre", titre: "Dépannage Pré Fleurie", description: "" },
      ],
      ecrireDescription: ecrit,
    };
    const bilan = await synchroniserAgenda(agenda, DONNEES, { debut: "2026-12-28", fin: "2027-01-28" });
    expect(ecrit).toHaveBeenCalledExactlyOnceWith("ok", BLOC);
    expect(bilan).toEqual({ modifies: 1, echecs: 0, ambigus: [{ id: "flou", titre: "Préventif Dupont", candidates: ["GAEC DUPONT", "EARL DUPONT"] }] });
  });
});

describe("clôture depuis les Préventifs", () => {
  const RAPPELS = [{ id: "a", equipementId: "r1", robot: "VMS 1", description: "Changer le joint" }];

  it("ne clôt le point qu'après confirmation", async () => {
    const cloturer = vi.fn(async () => {});
    render(<AlertePreventif ferme="Pré Fleurie" rappels={RAPPELS} onCloturer={cloturer} />);
    fireEvent.click(screen.getByRole("button", { name: "Marquer fait : VMS 1, Changer le joint" }));
    expect(cloturer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer fait : VMS 1, Changer le joint" }));
    await waitFor(() => expect(cloturer).toHaveBeenCalledExactlyOnceWith("a"));
  });

  it("reste en lecture seule sans droit de clôture", () => {
    render(<AlertePreventif ferme="Pré Fleurie" rappels={RAPPELS} />);
    expect(screen.getByRole("note")).toHaveTextContent("Changer le joint");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
