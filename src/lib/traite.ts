// Façade des règles métier : tout le code vit dans src/lib/traite/, un fichier par domaine.
// Les écrans et les tests importent toujours depuis "@/lib/traite".

export * from "./traite/commun";
export * from "./traite/astreinte";
export * from "./traite/pieces";
export * from "./traite/preventif";
export * from "./traite/statistiques";
export * from "./traite/equipements";
export * from "./traite/generation";
export * from "./traite/interventions";
export * from "./traite/droits";
export * from "./traite/navigation";
export * from "./traite/liste-depannage";
export * from "./traite/messagerie";
export * from "./traite/conseil";
export * from "./traite/reprise";
export * from "./traite/facturation";
