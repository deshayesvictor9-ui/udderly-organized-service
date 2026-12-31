/** Carnet VMS V300/V310 : référentiel fourni par le propriétaire, sans donnée enregistrée. */
export type NumeroKitV300 = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type OptionKitV300 = "occ" | "hn100" | "pcfTca" | "bvv";
export type KitV300 = {
  numero: NumeroKitV300;
  refKit: string;
  titreCourt: string;
  pointsCles: readonly string[];
  testVms: { type: "court" | "complet"; calibrationCompteurs: boolean };
  options: readonly { option: OptionKitV300; libelle: string; pointsCles: readonly string[] }[];
};
const court = { type: "court", calibrationCompteurs: false } as const;
const complet = { type: "complet", calibrationCompteurs: true } as const;
const occ = { option: "occ", libelle: "OCC", pointsCles: ["Seringue + joint"] } as const;
const hn = (texte: string): KitV300["options"][number] => ({ option: "hn100", libelle: "HN100", pointsCles: [texte] });
const pcf = (texte: string): KitV300["options"][number] => ({ option: "pcfTca", libelle: "PCF/TCA", pointsCles: [texte] });
const bvv = (texte: string): KitV300["options"][number] => ({ option: "bvv", libelle: "BVV", pointsCles: [texte] });
export const KITS_V300: readonly KitV300[] = [
  { numero: 1, refKit: "2150025306", titreCourt: "Vidange huile hydraulique, pulsateurs, filtres & séparation lait", pointsCles: [
    "Vidange huile centrale hydraulique + filtre/bague accouplement", "Kits pulsateurs (×2)", "Kit filtre désinfection", "Filtre 40 µm régulateur d'air", "Joints ligne de lavage VMS (×3)", "Tuyau péristaltique pompe SSO + calibrage", "Graissage valve 2 voies & rail séparation lait", "Test VMS court",
  ], testVms: court, options: [] },
  { numero: 2, refKit: "2150025307", titreCourt: "Pompe à lait, membranes vannes/réception & filtres dépose", pointsCles: [
    "Kit pompe à lait (bague graphite, joints, clip, rondelle)", "Membranes vannes tank (×3), séparation (×2) & joints", "Membranes bas de réception (réception, échantillonnage, mixer)", "Membranes valves de coupure (×4)", "Tête gobelet préparateur + soufflet", "Filtres vérins de dépose (×5)", "Test VMS court",
  ], testVms: court, options: [occ, hn("Flow module, diluant & nettoyage refroidissement")] },
  { numero: 3, refKit: "2150025308", titreCourt: "Coupelles laveuses, tuyaux à lait, pulsateurs & test complet", pointsCles: [
    "Coupelles laveuses (×4) + bande de protection + tuyaux à lait", "Kits pulsateurs (×2) + rondelles/joints", "Purge groupe valve + joints", "Membrane vanne détergent + calibrage dosages", "Joints filtre à lait", "Test VMS complet + calibration compteurs à lait",
  ], testVms: complet, options: [pcf("Joints & filtres cartouches"), bvv("Tuyau pompe doseuse + kit n°1")] },
  { numero: 4, refKit: "2150025309", titreCourt: "Préparateur complet, électrovannes & compteurs à lait", pointsCles: [
    "Gobelet préparateur complet (tête, joint, soufflet, tuyaux)", "Kits électrovannes magasin & module traite (filtres, rondelles, joints)", "Joints + tuyaux compteurs à lait", "Membranes valves de coupure (×5)", "Kit filtre désinfection", "Filtre 40 µm + filtre huile hydrau.", "Tuyau SSO + calibrage", "Test VMS court",
  ], testVms: court, options: [hn("Flow module, diluant & nettoyage refroidissement")] },
  { numero: 5, refKit: "2150025310", titreCourt: "Membranes vannes lavage, réception complète & pompe à lait", pointsCles: [
    "Membranes vannes de lavage (×9) + joints Ø25 (×16)", "Réfection complète réception (membranes + joints haut/bas + capteur niveau)", "Kit pompe à lait + ressort", "Membranes vannes tank (×3) & séparation (×2)", "Kits pulsateurs (×2)", "Test VMS court",
  ], testVms: court, options: [occ] },
  { numero: 6, refKit: "2150025311", titreCourt: "Coupelles + joints, tuyau collecteur & test complet", pointsCles: [
    "Coupelles laveuses (×4) + joints haut/bas", "Tête gobelet préparateur + soufflet", "Membranes valves de coupure (×4) + joints entrées d'air (×4)", "Joints sonde T° drainage & flotteur 12,5", "Purge groupe valve", "Membrane vanne détergent + calibrage", "Joints filtre à lait", "Tuyau du collecteur", "Test VMS complet + calibration compteurs à lait",
  ], testVms: complet, options: [pcf("Joints & filtres"), hn("Flow module, diluant & refroidissement"), bvv("Tuyau + kit n°1")] },
  { numero: 7, refKit: "2150025312", titreCourt: "1ers jets, piège sanitaire, bagues vérin bras & tuyaux air/puls.", pointsCles: [
    "Réfection complète unité 1ers jets (joints, manchon, vanne, tuyau pré-coudé)", "Réfection complète piège sanitaire (balle, manchon, joints, vanne)", "Joints clapets anti-retour (verticaux + horizontal)", "Bagues vérin bras robotisé (×4)", "Tuyaux d'air & pulsation", "Kits pulsateurs (×2)", "Filtre désinfection, filtre 40 µm & filtre huile hydrau.", "Tuyau SSO + calibrage", "Graissage rail séparation lait", "Test VMS court",
  ], testVms: court, options: [] },
  { numero: 8, refKit: "2150025313", titreCourt: "Amplificateurs magasin, préparateur complet & pompe à lait", pointsCles: [
    "Kits + joints amplificateurs magasin (×5)", "Gobelet préparateur complet (tête, joint, soufflet, tuyaux)", "Membranes valves de coupure (×5)", "Membranes bas réception + membrane vanne de vidange", "Membranes vannes tank (×3) & séparation (×2)", "Kit pompe à lait", "Test VMS court",
  ], testVms: court, options: [occ, hn("Flow module, diluant & refroidissement")] },
  { numero: 9, refKit: "2150025314", titreCourt: "Coupelles laveuses, tuyaux à lait, pulsateurs & test complet", pointsCles: [
    "Coupelles laveuses (×4) + bande de protection + tuyaux à lait", "Kits pulsateurs (×2) + rondelles/joints", "Purge groupe valve + joint", "Membrane vanne détergent + calibrage dosages", "Joints filtre à lait", "Test VMS complet + calibration compteurs à lait",
  ], testVms: complet, options: [pcf("Joints & filtres"), bvv("Tuyau + kit n°1")] },
  { numero: 10, refKit: "2150025315", titreCourt: "Électrovannes, boîtier contrôle/E-S & compteurs à lait", pointsCles: [
    "Kits électrovannes magasin & module traite (filtres, rondelles, joints)", "Entrées d'air boîtier contrôle + joint régulateur boîtier E/S", "Joints + tuyaux compteurs à lait", "Membranes valves de coupure (×4)", "Tête gobelet préparateur + soufflet", "Filtre désinfection, filtre 40 µm & filtre huile hydrau.", "Tuyau SSO + calibrage", "Test VMS court",
  ], testVms: court, options: [hn("Flow module, diluant & refroidissement")] },
  { numero: 11, refKit: "2150025316", titreCourt: "Tuyaux lavage/trayons, réception complète & pompe à lait (+ balle)", pointsCles: [
    "Tuyaux eau de lavage & nettoyage trayons (Ø16/Ø22) + tuyau silicone 22/36 gobelet laveur", "Réfection complète réception (membranes + joints haut/bas + capteur niveau)", "Kit pompe à lait + balle + ressort + rondelle", "Membranes vannes tank (×3) & séparation (×2)", "Kits pulsateurs (×2)", "Test VMS court",
  ], testVms: court, options: [occ] },
  { numero: 12, refKit: "2150025317", titreCourt: "Préparateur complet, coupelles, tuyau collecteur & test complet", pointsCles: [
    "Gobelet préparateur complet (tête, joint, soufflet, tuyaux)", "Coupelles laveuses (×4)", "Membranes valves de coupure (×5) + joints entrées d'air (×4)", "Purge groupe valve + joint", "Membrane vanne détergent + calibrage dosages", "Joints filtre à lait", "Tuyau du collecteur", "Test VMS complet + calibration compteurs à lait",
  ], testVms: complet, options: [pcf("Joints & filtres"), hn("Flow module, diluant & refroidissement"), bvv("Tuyau + kit n°1 + kit n°2")] },
];

/** Accepte aussi V310 dans les fiches importées, sans ajouter de modèle saisissable. */
export function estGammeV300(modele: string | null | undefined): boolean {
  return !!modele && /^(?:VMS\s+)?V3(?:00|10)$/i.test(modele.trim());
}
export function kitV300(numero: number | null | undefined): KitV300 | null {
  return KITS_V300.find((kit) => kit.numero === numero) ?? null;
}
export function kitPourEquipement(modele: string | null | undefined, numero: number | null | undefined): KitV300 | null {
  return estGammeV300(modele) ? kitV300(numero) : null;
}
/** Ne pas confondre MCA et PCF/TCA : aucun alias matériel n'est déduit. */
export function optionKitEquipee(option: OptionKitV300, options: readonly string[]): boolean {
  const noms: Record<OptionKitV300, readonly string[]> = { occ: ["OCC"], hn100: ["HN", "HN100"], pcfTca: ["PCF", "TCA", "PCF/TCA"], bvv: ["BVV"] };
  return options.some((o) => noms[option].includes(o.toUpperCase()));
}
