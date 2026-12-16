import type { Equipement, Ferme, Intervention } from "./traite";

export const FERMES_DEMO: Ferme[] = [
  {
    id: "f1",
    nom: "GAEC des Trois Chênes",
    commune: "Plouigneau (29)",
    telephone: "02 61 91 12 34",
    noteAcces:
      "Entrée par le chemin derrière le hangar à paille. Chien attaché côté laiterie. Clé de la salle des machines chez l'éleveur.",
  },
  {
    id: "f2",
    nom: "EARL du Val Fleuri",
    commune: "Saint-Hilaire-du-Harcouët (50)",
    telephone: "02 61 91 56 78",
    noteAcces:
      "Portail automatique, code 2580. Se garer devant la laiterie, ne pas bloquer le passage du camion de collecte.",
  },
];

export const EQUIPEMENTS_DEMO: Equipement[] = [
  {
    id: "e1",
    fermeId: "f1",
    nom: "Robot 1",
    categorie: "Robot de traite",
    numeroSerie: "RT-2021-004587",
    alerte: "Alerte : la pièce ref 98765432 a été changée 2 fois ces 90 derniers jours",
  },
  {
    id: "e2",
    fermeId: "f1",
    nom: "Robot 2",
    categorie: "Robot de traite",
    numeroSerie: "RT-2021-004588",
    alerte: "",
  },
  {
    id: "e3",
    fermeId: "f1",
    nom: "Système vapeur",
    categorie: "Système de désinfection",
    numeroSerie: "SV-2022-001203",
    alerte: "",
  },
  {
    id: "e4",
    fermeId: "f2",
    nom: "Tank à lait",
    categorie: "Tank",
    numeroSerie: "TK-2019-8000L-0312",
    alerte: "",
  },
];

export const INTERVENTIONS_DEMO: Intervention[] = [
  {
    id: "i6",
    equipementId: "e4",
    date: "2026-12-10",
    type: "depannage",
    technicien: "Karim Benali",
    dureeMinutes: 120,
    probleme: "Lait à 7 °C en fin de traite, le groupe froid ne s'arrête plus.",
    travaux: "Remplacement du thermostat, complément de fluide, contrôle de la descente en température.",
    remarques: "",
    pieces: [
      { reference: "62400871", designation: "Thermostat de cuve", quantite: 1, aRecommander: true },
    ],
    saisiCodial: false,
  },
  {
    id: "i1",
    equipementId: "e1",
    date: "2026-12-02",
    type: "depannage",
    technicien: "Julien Morel",
    dureeMinutes: 95,
    probleme: "Échecs de branchement répétés sur le quartier arrière gauche.",
    travaux: "Remplacement du capteur de position du bras, recalibrage et essai sur 8 vaches.",
    remarques: "",
    pieces: [
      { reference: "98765432", designation: "Capteur de position bras", quantite: 1, aRecommander: true },
    ],
    saisiCodial: false,
  },
  {
    id: "i4",
    equipementId: "e2",
    date: "2026-11-20",
    type: "depannage",
    technicien: "Sophie Lambert",
    dureeMinutes: 45,
    probleme: "Fuite d'air sur le vérin de la porte de sortie.",
    travaux: "Remplacement des raccords, contrôle de la pression du circuit.",
    remarques: "",
    pieces: [
      { reference: "71003318", designation: "Raccord pneumatique 8 mm", quantite: 2, aRecommander: false },
    ],
    saisiCodial: false,
  },
  {
    id: "i5",
    equipementId: "e3",
    date: "2026-11-05",
    type: "preventive",
    technicien: "Karim Benali",
    dureeMinutes: null,
    probleme: "",
    travaux: "Détartrage du générateur, contrôle des buses et de la soupape de sécurité.",
    remarques: "Eau très calcaire : prévoir un adoucisseur ou rapprocher les détartrages.",
    pieces: [
      { reference: "88210045", designation: "Joint de cuve", quantite: 1, aRecommander: false },
    ],
    saisiCodial: false,
  },
  {
    id: "i2",
    equipementId: "e1",
    date: "2026-10-08",
    type: "depannage",
    technicien: "Sophie Lambert",
    dureeMinutes: 70,
    probleme: "Alarme bras de traite, dérive de position en cours de traite.",
    travaux: "Remplacement du capteur de position, changement de deux flexibles à lait usés.",
    remarques: "",
    pieces: [
      { reference: "98765432", designation: "Capteur de position bras", quantite: 1, aRecommander: false },
      { reference: "45120078", designation: "Flexible à lait 16 mm", quantite: 2, aRecommander: false },
    ],
    saisiCodial: true,
  },
  {
    id: "i3",
    equipementId: "e1",
    date: "2026-09-15",
    type: "preventive",
    technicien: "Julien Morel",
    dureeMinutes: null,
    probleme: "",
    travaux: "Entretien semestriel : manchons, filtres, contrôle de la pulsation et du niveau de vide.",
    remarques: "Compresseur bruyant au démarrage, à surveiller au prochain passage.",
    pieces: [
      { reference: "30014455", designation: "Manchon trayeur", quantite: 4, aRecommander: false },
      { reference: "30020911", designation: "Filtre à air", quantite: 1, aRecommander: false },
    ],
    saisiCodial: true,
  },
  {
    id: "i7",
    equipementId: "e4",
    date: "2026-08-28",
    type: "preventive",
    technicien: "Julien Morel",
    dureeMinutes: null,
    probleme: "",
    travaux: "Contrôle annuel du groupe froid, nettoyage du condenseur, test du lavage automatique.",
    remarques: "",
    pieces: [],
    saisiCodial: true,
  },
];

export const NOTES_DEMO: Record<string, string> = {
  e1: "Le capteur de bras lâche vite sur ce robot : vérifier le faisceau et l'humidité dans le boîtier avant de le rechanger.",
};
