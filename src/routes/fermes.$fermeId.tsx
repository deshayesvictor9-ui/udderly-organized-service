import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, KeyRound, MapPin, Phone, Plus, TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Introuvable, Page, Retour } from "@/components/page";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { CATEGORIES, lienTelephone, type Categorie } from "@/lib/traite";

export const Route = createFileRoute("/fermes/$fermeId")({
  head: () => ({
    meta: [
      { title: "Fiche ferme — TraiteTrack" },
      { name: "description", content: "Coordonnées, note d'accès et équipements suivis sur la ferme." },
      { property: "og:title", content: "Fiche ferme — TraiteTrack" },
      { property: "og:description", content: "Coordonnées, note d'accès et équipements suivis sur la ferme." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FicheFerme,
});

function FicheFerme() {
  const { fermeId } = Route.useParams();
  const { fermes, equipements, ajouterEquipement } = useStore();
  const [ajout, setAjout] = useState(false);
  const [nom, setNom] = useState("");
  const [categorie, setCategorie] = useState<Categorie>("Robot de traite");
  const [serie, setSerie] = useState("");

  const ferme = fermes.find((f) => f.id === fermeId);
  if (!ferme) return <Introuvable quoi="Ferme" />;
  const eqs = equipements.filter((e) => e.fermeId === ferme.id);

  function valider(e: FormEvent) {
    e.preventDefault();
    if (!nom.trim()) return;
    ajouterEquipement({
      id: crypto.randomUUID(),
      fermeId,
      nom: nom.trim(),
      categorie,
      numeroSerie: serie.trim() || "Non renseigné",
      alerte: "",
    });
    toast.success(`${nom.trim()} ajouté`);
    setNom("");
    setSerie("");
    setCategorie("Robot de traite");
    setAjout(false);
  }

  return (
    <Page>
      <Retour to="/" label="Fermes" />
      <section className="panel overflow-hidden">
        <div className="bg-primary p-5 text-primary-foreground">
          <h1 className="text-4xl font-bold leading-tight">{ferme.nom}</h1>
          <p className="mt-1 flex items-center gap-2 text-lg text-primary-foreground/85">
            <MapPin className="size-5 shrink-0" aria-hidden />
            {ferme.commune}
          </p>
        </div>
        <div className="flex flex-col gap-4 p-5">
          <a href={lienTelephone(ferme.telephone)} className="tap tap-action w-full text-2xl">
            <Phone className="size-7" aria-hidden />
            {ferme.telephone}
          </a>
          <div className="rounded-xl bg-secondary p-4">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <KeyRound className="size-5" aria-hidden />
              Note d'accès
            </h2>
            <p className="mt-1 text-lg leading-snug">{ferme.noteAcces}</p>
          </div>
        </div>
      </section>

      <div className="mt-7 flex items-end justify-between gap-3">
        <h2 className="text-3xl font-bold">Équipements ({eqs.length})</h2>
      </div>
      <ul className="mt-3 flex flex-col gap-3">
        {eqs.map((e) => (
          <li key={e.id}>
            <Link
              to="/equipements/$equipementId"
              params={{ equipementId: e.id }}
              className="panel grid min-h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 hover:border-primary focus-visible:outline-3 focus-visible:outline-ring"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-display text-2xl font-bold">
                  <span className="truncate">{e.nom}</span>
                  {e.alerte && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive px-2.5 py-0.5 font-sans text-sm font-bold text-destructive-foreground">
                      <TriangleAlert className="size-4" aria-hidden />
                      Alerte
                    </span>
                  )}
                </p>
                <p className="truncate text-muted-foreground">
                  {e.categorie} · N° {e.numeroSerie}
                </p>
              </div>
              <ChevronRight className="size-8 shrink-0 text-primary" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" className="tap tap-outline mt-4 w-full border-dashed" onClick={() => setAjout(true)}>
        <Plus className="size-7" aria-hidden />
        Ajouter un équipement
      </button>

      <Dialog open={ajout} onOpenChange={setAjout}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Ajouter un équipement</DialogTitle>
            <DialogDescription className="text-base">{ferme.nom}</DialogDescription>
          </DialogHeader>
          <form onSubmit={valider} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 font-semibold">
              Nom de l'équipement
              <input className="field font-normal" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Robot 3" required />
            </label>
            <label className="flex flex-col gap-1.5 font-semibold">
              Catégorie
              <select className="field font-normal" value={categorie} onChange={(e) => setCategorie(e.target.value as Categorie)}>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 font-semibold">
              Numéro de série
              <input className="field font-normal" value={serie} onChange={(e) => setSerie(e.target.value)} placeholder="Facultatif" />
            </label>
            <button type="submit" className="tap tap-action w-full">
              Ajouter
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
