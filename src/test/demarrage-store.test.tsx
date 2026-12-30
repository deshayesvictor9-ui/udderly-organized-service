import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profil } from "@/lib/traite";
const etat = vi.hoisted(() => ({ profil: vi.fn(), fermes: vi.fn(), equipements: vi.fn(), interventions: vi.fn(), catalogue: vi.fn(), optitraite: vi.fn(), rechercher: vi.fn(), scan: vi.fn(), enregistrer: vi.fn(), suivi: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/donnees", () => ({ chargerProfil: etat.profil, chargerFermes: etat.fermes, chargerEquipements: etat.equipements, chargerInterventions: etat.interventions, chargerInterventionsAnciennes: async () => [], chargerCatalogue: etat.catalogue, chercherPieceParCode: etat.scan, rechercherPieces: etat.rechercher, chargerDocs: async () => [], chargerRappels: async () => [], chargerAstreintes: async () => [], chargerEquipe: async () => [] }));
vi.mock("@/lib/catalogue.functions", () => ({ importerLotArticles: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/fermes-import.functions", () => ({ appliquerFermes: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/rappels-source.functions", () => ({ epinglerRappelSecondaire: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/lib/astreinte.functions", () => ({ corrigerHoraires: vi.fn().mockResolvedValue([]), marquerFeuilleEnvoyee: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/equipements.functions", () => ({ supprimerEquipement: vi.fn().mockResolvedValue([]), restaurerEquipement: vi.fn() }));
vi.mock("@/lib/conseil.functions", () => ({ enregistrerConseil: vi.fn() }));
vi.mock("@/lib/suppressions.functions", () => ({ supprimerFerme: vi.fn().mockResolvedValue([]), supprimerIntervention: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/interventions.functions", () => ({ modifierIntervention: vi.fn().mockResolvedValue([]), enregistrerIntervention: etat.enregistrer, verifierDoublonIntervention: vi.fn() }));
vi.mock("@/lib/optitraite.functions", () => ({ listerOptitraite: etat.optitraite, supprimerControleOptitraite: vi.fn().mockResolvedValue([]), validerOptitraite: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/preventifs.functions", () => ({ enregistrerSuiviFerme: etat.suivi }));
vi.mock("@/lib/facturation.functions", () => ({ chargerPiecesSousSeuil: vi.fn().mockResolvedValue([]), chargerPrixAFacturer: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/agenda-tant-quon-y-est.functions", () => ({ synchroniserAgendaTantQuOnYEst: vi.fn() }));
import { StoreProvider, useStore, useRecherchePieces } from "@/lib/store";
import { ChargementInterventions } from "@/components/chargement-interventions";
const profil: Profil = { id: "victor", nomComplet: "Victor", role: "tech", concessionId: "c", concessionNom: "ALDS", concession: { id: "c", nom: "ALDS", logoChemin: "", adresse: "", telephone: "", emailSecretariat: "", alerteMin: 2, alerteJours: 90 }, superAdmin: false, suspendue: false, inspection: null, inviteNotificationsVue: true };
let magasin: ReturnType<typeof useStore>;
function Ecran() {
 const s = useStore();
 magasin=s;
 const recherche = useRecherchePieces("joint");
 return <><h1>Fermes prêtes</h1><p>{s.interventionsEnChargement ? "Attente interventions" : s.interventionsEnErreur ? "Erreur interventions" : `${s.interventions.length} rapports`}</p><button onClick={() => void s.ajouterIntervention({ equipementId: "r", fermeId: "f", date: "2026-12-28", type: "depannage", technicien: "Victor", dureeMinutes: 30, probleme: "Joint", travaux: "", remarques: "", pieces: [], numeroVisite: null, photos: [], aPrevoir: "", astreinte: false, heureDebut: null, heureFin: null, motifAstreinte: "", demande: "test-demarrage" })}>Enregistrer un rapport</button><button onClick={s.demanderCatalogue}>Pièces</button><button onClick={s.demanderOptitraite}>Optitraite</button><button onClick={() => void s.validerPreventifFerme({ fermeId: "f", date: "2026-12-28", kit: null, creerRapport: true })}>Valider le préventif</button><span>Catalogue : {s.catalogue.length}</span><span>Contrôles : {s.optitraite.length}</span><span>Recherche : {recherche.resultats.length}</span>{s.interventionsEnErreur && <ChargementInterventions titre="Chronologie" />}</>;
}
let qc: QueryClient;
beforeEach(() => {
 vi.clearAllMocks();
 qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
 etat.profil.mockResolvedValue(profil); etat.fermes.mockResolvedValue([]); etat.equipements.mockResolvedValue([]);
 etat.catalogue.mockResolvedValue([{ id: "p", reference: "A", designation: "Joint", codeBarres: "123", anciennesRefs: "" }]);
 etat.suivi.mockResolvedValue({ ok: true });
 etat.enregistrer.mockResolvedValue({ ok: true, id: "nouveau", complete: true, pieces: { ok: true }, emprunts: true });
 etat.optitraite.mockResolvedValue([{ id: "o" }]);
 etat.rechercher.mockResolvedValue([{ id: "p", reference: "A", designation: "Joint", codeBarres: "123", anciennesRefs: "" }]);
});
afterEach(() => { cleanup(); qc.clear(); });
const ouvrir = () => render(<QueryClientProvider client={qc}><StoreProvider userId="victor" onDeconnexion={() => {}}><Ecran /></StoreProvider></QueryClientProvider>);
describe("Démarrage progressif", () => {
 it("rend la main après enregistrement sans attendre la relecture des rapports", async () => {
   etat.interventions.mockResolvedValueOnce([]).mockImplementation(() => new Promise(() => {}));
   ouvrir(); await screen.findByText("0 rapports");
   await act(async () => { const id=await magasin.ajouterIntervention({ equipementId: "r", fermeId: "f", date: "2026-12-28", type: "depannage", technicien: "Victor", dureeMinutes: 30, probleme: "Joint", travaux: "", remarques: "", pieces: [], numeroVisite: null, photos: [], aPrevoir: "", astreinte: false, heureDebut: null, heureFin: null, motifAstreinte: "", demande: "test-demarrage" }); expect(id).toBe("nouveau"); });
 });
 it("un envoi lent n’est plus coupé par une durée totale fixe : seul le silence du réseau l’interrompt", async () => {
   etat.interventions.mockResolvedValue([]);
   ouvrir(); await screen.findByText("0 rapports");
   etat.enregistrer.mockImplementation(() => new Promise((r) => setTimeout(() => r({ ok: true, id: "lent", complete: true, pieces: { ok: true }, emprunts: true }), 20_000)));
   vi.useFakeTimers();
   try {
     await act(async () => {
       const attendu = expect(magasin.ajouterIntervention({ equipementId: "r", fermeId: "f", date: "2026-12-28", type: "depannage", technicien: "Victor", dureeMinutes: 30, probleme: "Joint", travaux: "", remarques: "", pieces: [], numeroVisite: null, photos: [], aPrevoir: "", astreinte: false, heureDebut: null, heureFin: null, motifAstreinte: "", demande: "test-lent" })).resolves.toBe("lent");
       await vi.advanceTimersByTimeAsync(20_000);
       await attendu;
     });
   } finally { vi.useRealTimers(); }
   // L’en-tête qui soumet cet envoi au délai d’inactivité est bien posé.
   expect(etat.enregistrer.mock.calls[0]?.[0].headers).toEqual({ "x-laits-rapport": "1" });
 });
 it("Marquer fait sans kit conserve sa visite après relecture puis avance à l’action suivante", async () => {
   etat.interventions.mockResolvedValueOnce([]).mockResolvedValue([{id:"rapport",equipementId:"r",equipementIds:["r"],type:"preventif",numeroVisite:1,date:"2026-12-29"}]);
   etat.equipements.mockResolvedValue([{id:"r",fermeId:"f",categorie:"Station de traite",nom:"Robot"}]);
   etat.enregistrer.mockRejectedValueOnce(new Error("réponse perdue")).mockResolvedValue({ok:true,id:"rapport",complete:true,pieces:{ok:true},emprunts:true});
   ouvrir(); await screen.findByText("0 rapports");
   const saisie={fermeId:"f",date:"2026-12-29",kit:null,creerRapport:true};
   await act(async()=>{ await expect(magasin.validerPreventifFerme(saisie)).rejects.toThrow(/Réessayez/); });
   await screen.findByText("1 rapports");
   const premier=etat.enregistrer.mock.calls[0]?.[0].data.creation;
   await act(async()=>{ await magasin.validerPreventifFerme(saisie); });
   expect(etat.enregistrer.mock.calls[1]?.[0].data.creation.p_request_id).toBe(premier.p_request_id);
   expect(etat.enregistrer.mock.calls[1]?.[0].data.creation.p_visit_number).toBe(premier.p_visit_number);
   expect(premier.p_visit_number).toBe(1);
   await act(async()=>{ await magasin.validerPreventifFerme({...saisie,date:"2027-04-29"}); });
   expect(etat.enregistrer.mock.calls[2]?.[0].data.creation.p_visit_number).toBe(2);
 });
 it("Marquer fait conserve le même identifiant après perte de la réponse", async () => {
   etat.interventions.mockResolvedValue([]); etat.equipements.mockResolvedValue([{id:"r",fermeId:"f",categorie:"Station de traite",nom:"Robot"}]);
   etat.enregistrer.mockRejectedValueOnce(new Error("réponse perdue")).mockResolvedValueOnce({ok:true,id:"rapport",complete:true,pieces:{ok:true},emprunts:true});
   ouvrir(); await screen.findByText("0 rapports");
   const saisie={fermeId:"f",date:"2026-12-29",kit:3,creerRapport:true};
   await act(async()=>{ await expect(magasin.validerPreventifFerme(saisie)).rejects.toThrow(/Réessayez/); });
   const premier=etat.enregistrer.mock.calls[0]?.[0].data.creation.p_request_id;
   await act(async()=>{ await magasin.validerPreventifFerme(saisie); });
   expect(etat.enregistrer.mock.calls[1]?.[0].data.creation.p_request_id).toBe(premier); expect(premier).toBeTruthy();
 });
 it("affiche les fermes sans attendre les interventions et ne lit les listes lourdes qu’à la demande", async () => {
  let finir!: (r: never[]) => void;
  etat.interventions.mockImplementation(() => new Promise<never[]>((r) => { finir = r; }));
  ouvrir();
  await screen.findByRole("heading", { name: "Fermes prêtes" });
  expect(screen.getByText("Attente interventions")).toBeVisible();
  expect(etat.catalogue).not.toHaveBeenCalled(); expect(etat.optitraite).not.toHaveBeenCalled();
  await screen.findByText("Recherche : 1");
  fireEvent.click(screen.getByRole("button", { name: "Pièces" }));
  await screen.findByText("Catalogue : 1");
  fireEvent.click(screen.getByRole("button", { name: "Optitraite" }));
  await screen.findByText("Contrôles : 1");
  fireEvent.click(screen.getByRole("button", { name: "Pièces" }));
  expect(etat.catalogue).toHaveBeenCalledTimes(1);
  finir([]); await screen.findByText("0 rapports");
 });
 it("relit les rapports après une création pendant le premier chargement", async () => {
  let finir!: (r: never[]) => void;
  etat.interventions.mockImplementationOnce(() => new Promise<never[]>((r) => { finir = r; })).mockResolvedValueOnce([{ id: "nouveau" }]);
  ouvrir(); await screen.findByText("Attente interventions");
  fireEvent.click(screen.getByRole("button", { name: "Enregistrer un rapport" }));
  await screen.findByText("1 rapports");
  expect(etat.interventions).toHaveBeenCalledTimes(2);
  finir([]);
  expect(screen.getByText("1 rapports")).toBeVisible();
 });
 it("attend les rapports avant de déduire le kit d’un préventif", async () => {
  let finir!: (r: never[]) => void;
  etat.interventions.mockImplementationOnce(() => new Promise<never[]>((r) => { finir = r; })).mockResolvedValue([]);
  ouvrir(); await screen.findByText("Attente interventions");
  fireEvent.click(screen.getByRole("button", { name: "Valider le préventif" }));
  expect(etat.suivi).not.toHaveBeenCalled();
  finir([]);
  await waitFor(() => expect(etat.suivi).toHaveBeenCalledTimes(1));
 });
 it("ne bloque pas l’application sur une panne des interventions et permet de réessayer", async () => {
  etat.interventions.mockRejectedValueOnce(new Error("réseau")).mockResolvedValueOnce([]);
  ouvrir(); await screen.findByText("Erreur interventions");
  expect(screen.queryByText("0 rapports")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  await screen.findByText("0 rapports");
  await waitFor(() => expect(etat.interventions).toHaveBeenCalledTimes(2));
 });
});
