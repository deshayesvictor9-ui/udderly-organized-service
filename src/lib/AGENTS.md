# src/lib rules

- Interventions cache (`useStore().interventions`) holds only the recent window plus every report not yet processed in Codial; screens that need an entity's full history use `useHistoriqueDe(equipementIds)`, and the full archive loads only through `chargerHistoriqueComplet()`. Why: the full table is too heavy for phones.
