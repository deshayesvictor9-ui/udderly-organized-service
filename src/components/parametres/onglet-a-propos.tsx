import { BarChart3, CalendarClock, ClipboardList, ListChecks, MessagesSquare, PackageSearch, Sparkles, Tractor, Wrench, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { DialogueHistoriqueNouveautes, DialogueNouveautes } from "@/components/nouveautes";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { marquerVersionVue, MISE_A_JOUR } from "@/lib/nouveautes";
import { useStore } from "@/lib/store";

const CREATEUR = "Victor D.";

/** Résumé de ce que fait réellement l'application : à compléter quand un module est ajouté ou retiré. */
const FONCTIONS: { titre: string; icon: LucideIcon; texte: string }[] = [
  { titre: "Interventions terrain", icon: Wrench, texte: "Un ou plusieurs robots, ou hors robot. Compte-rendu unique dicté ou saisi, présence client, photos compressées, hors ligne avec envoi automatique." },
  { titre: "Pièces, garanties & prêts", icon: PackageSearch, texte: "Catalogue avec recherche, scan et import Codial. Suivi par robot, alerte « Pièce < 1 an », pièces à redonner entre collègues, pièces à recevoir et stock camion personnel." },
  { titre: "Liste dépannage & tournée GPS", icon: ListChecks, texte: "Attribution par couleur, ferme reconnue, rappels « Tant que tu y es », itinéraire à étapes, fiche créée en 1 clic." },
  { titre: "Entretiens programmés", icon: CalendarClock, texte: "Préventifs kits 1 à 12, contrôle Optitraite annuel, compresseurs tous les ans, rappels pour la prochaine visite." },
  { titre: "Fermes & équipements", icon: Tractor, texte: "Fiches ferme et robot, accès et « Y aller », étiquettes QR, documents techniques, historique et chronologie." },
  { titre: "Secrétariat & clients", icon: ClipboardList, texte: "Validation Codial rapide, commandes et garanties, rapports PDF et mail, feuilles d'astreinte." },
  { titre: "Statistiques & bilans", icon: BarChart3, texte: "Vue du parc, pannes récurrentes, bilan annuel et bilans par client, en PDF ou CSV." },
  { titre: "Équipe & confort", icon: MessagesSquare, texte: "Chats avec photos et notifications, rôles, plusieurs concessions cloisonnées, menu et barre mobile réglables, mode sombre, texte agrandi." },
];

const MENTIONS: { id: string; titre: string; texte: string }[] = [
  {
    id: "propriete",
    titre: "Conception & propriété intellectuelle",
    texte: `Lait's Track est conçu et développé par ${CREATEUR} L'ensemble de l'application (code, interface, structure, visuels et marque) est protégé par le droit d'auteur. Toute reproduction ou diffusion sans autorisation est interdite.`,
  },
  {
    id: "usage",
    titre: "Usage & responsabilité",
    texte: "Outil professionnel d'aide au suivi technique et administratif. Les indicateurs automatiques (échéances, alertes garantie < 1 an, statistiques) restent soumis à vérification par l'équipe.",
  },
  {
    id: "donnees",
    titre: "Données & confidentialité (RGPD)",
    texte: "Les données sont utilisées exclusivement pour l'activité de la concession, isolées par espace sécurisé avec accès par rôle, jamais revendues ni partagées à des tiers commerciaux. Les demandes d'accès, de rectification ou de suppression se font auprès de l'administrateur de la concession.",
  },
  {
    id: "technique",
    titre: "Environnement technique",
    texte: "Application web progressive (PWA) avec base sécurisée et échanges chiffrés HTTPS.",
  },
];

/** « À propos » : identité, résumé des fonctions et mentions légales. Ouvert à tous les rôles, lecture seule comprise. */
export function OngletAPropos({ userId }: { userId: string }) {
  const { profil } = useStore();
  const [nouveautes, setNouveautes] = useState(false);
  const [historique, setHistorique] = useState(false);

  function fermerNouveautes() {
    marquerVersionVue(userId);
    setNouveautes(false);
  }

  return (
    <section aria-label="À propos" className="flex flex-col gap-4">
      <div className="panel flex flex-col gap-3 p-4">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <img src="/favicon.svg" alt="" width={56} height={56} className="size-14 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
              Lait's Track
              <span className="rounded-full bg-primary px-2.5 py-0.5 font-mono text-sm font-bold text-primary-foreground">v{MISE_A_JOUR.version}</span>
            </h2>
            <p className="text-muted-foreground">Suivi terrain & gestion de maintenance robots de traite</p>
          </div>
        </div>
        <div className="rounded-xl border-l-4 border-accent bg-secondary px-3 py-2">
          <p className="text-lg font-semibold">Créé et développé par {CREATEUR}</p>
          <p className="text-sm text-muted-foreground">© 2026 {CREATEUR} — Tous droits réservés</p>
        </div>
        <button type="button" className="tap-sm self-start text-primary hover:bg-secondary" onClick={() => setNouveautes(true)}>
          <Sparkles className="size-4 shrink-0" aria-hidden />
          Voir les dernières nouveautés
        </button>
        <button type="button" className="tap-sm self-start text-primary-text hover:bg-secondary" onClick={() => setHistorique(true)}>Voir les 10 dernières mises à jour</button>
      </div>

      <div className="panel p-4">
        <h2 className="text-xl font-bold">Ce que sait faire Lait's Track</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {FONCTIONS.map(({ titre, icon: Icon, texte }) => (
            <li key={titre} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5 rounded-xl border-2 border-border bg-background p-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="font-semibold leading-tight">{titre}</h3>
                <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{texte}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="panel p-4">
        <h2 className="text-xl font-bold">Mentions légales</h2>
        <Accordion type="multiple" className="mt-1">
          {MENTIONS.map(({ id, titre, texte }) => (
            <AccordionItem key={id} value={id} className="last:border-b-0">
              <AccordionTrigger className="min-h-14 py-2 text-base font-semibold">{titre}</AccordionTrigger>
              <AccordionContent className="text-sm leading-relaxed text-muted-foreground">{texte}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>

      <DialogueNouveautes ouverte={nouveautes} onFermer={fermerNouveautes} role={profil.role} />
      <DialogueHistoriqueNouveautes ouverte={historique} onFermer={() => setHistorique(false)} role={profil.role} />
    </section>
  );
}
