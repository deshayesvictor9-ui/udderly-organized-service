<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Screens read and write app data only through `useStore()` (`src/lib/store.tsx`), which wraps the Supabase calls and row mapping in `src/lib/donnees.ts`. Why: one place for queries, cache keys and DB-to-app naming.
- Tenant isolation is enforced in the database: every data table carries `concession_id` (default `current_concession_id()`), RLS compares it to the caller's, and child tables use composite foreign keys `(parent_id, concession_id)`. Never filter by concession in app code as the security boundary, and never accept a concession id from the browser.
- Team management (`src/lib/equipe.functions.ts`): the signup trigger always puts a new auth user in a fresh empty concession, so the server function re-attaches the profile and role with the admin client and deletes that empty concession; never rely on auth metadata for the attachment, and never put concession or role in `user_metadata`. Why: metadata is not visible to the trigger at insert, and `user_metadata` is user-editable.
- Roles live in `public.user_roles` (enum `app_role`), not on `profiles`; privileged actions are server functions that check `has_role` through the caller's client before using the admin client. Why: prevents self-promotion.
- Signed-in pages live under `src/routes/_authenticated/` (client-side gate, `ssr: false`); `/auth` is the only public page. Server functions get the session bearer from `src/lib/supabase-bearer.ts`, registered in `src/start.ts`.
- Pure display/business helpers and types live in `src/lib/traite/` (one file per domain, `interne.ts` not re-exported), imported through the code-free barrel `src/lib/traite.ts`, tested in `src/test/traite.test.ts`. Why: testable rules, and callers never depend on the split.
- The chat list comes from the service-role-only SQL function `chat_liste_conversations`, with the per-thread read as fallback while its script is not run. Why: one request, and publishing never depends on the script.
- Each build writes its id into the code and `/version.json` (`vite.config.ts`); a screen holding unsaved input registers with `surveillerRechargement()` before the update reload. Why: an update must never lose a draft, and no caching worker exists.
- Fonts are `@fontsource/*` imports in `src/styles.css`, never a third-party URL. Why: no call to Google, lighter on weak networks.
- Installability is manifest-only; `public/sw.js` is push-only (no `fetch` handler, no cache). Why: caching workers break previews; offline only via the PWA skill.
- Touch UI uses the `tap*`, `field`, `bigcheck` and `panel` utilities from `src/styles.css`. Why: guarantees 56px glove-friendly targets and consistent contrast.
- AI audio parsing is the server function in `src/lib/dictee.functions.ts` (Gemini REST call in `dictee.server.ts`, user's own `GEMINI_API_KEY`), not a Supabase Edge Function. Why: this stack does not allow new Edge Functions; the user chose their own Gemini key over the Lovable gateway.
- Concession logos live in the private Storage bucket `concession-logos` under `<concession_id>/`, written by admins only (storage policies) and read once as a data URL through `useStore().logoUrl`. Why: the workspace blocks public buckets, and the PDF needs the image in memory.
- Technical PDFs live in the private Storage bucket `technical-docs` under `<concession_id>/` (admin-only writes via storage and table policies); screens open them through pre-signed links from `useStore().liensDocs`, refreshed before expiry. Why: public buckets are blocked, and a real `<a target="_blank">` opens reliably on phones.
- Intervention photos live in the private Storage bucket `intervention-photos` under `<concession_id>/`, compressed in the browser before upload and shown through short-lived signed links from `useLiensPhotos()`; an intervention is saved through the `creer_intervention_astreinte` RPC (intervention, parts, photos, follow-up and on-call entries in one transaction). Why: public buckets are blocked, and a partial save must never happen.
- Per-device technician preferences (dark mode, larger text, default "to reorder") live in `src/lib/preferences.tsx` (localStorage per user id), never in the database; dark mode is the `.dark` token block in `src/styles.css`, with `--primary-text` / `--destructive-text` for text and borders. Why: brand fills stay fixed while text stays readable on dark.

- On-call sheets use `on_call_entries`: technicians manage only their own entries, admins manage their concession, secretaries read and only mark sheets as sent through a role-checked server function. Why: keeps payroll information scoped and edits separate from reporting.
- Super-Admin (`src/lib/super-admin.functions.ts`, page `/super-admin`): status lives only in the protected `super_admins` table, and every function checks `rpc('is_super_admin')` through the caller's client before using the admin client; the inspected concession is stored there and applied by `current_concession_id()`, never by browser state. Why: one owner manages all tenants without weakening RLS; this is the only place a concession id may come from the browser.
- Warranty flags on parts (`intervention_parts.under_warranty`) are set right after the save RPC by the server function in `src/lib/garantie.functions.ts` (caller must be the intervention's author or an admin), and farm-creation commissioning dates by a follow-up update, because the user manages the schema and the RPCs do not carry these fields. Why: no migrations are run from here, and browsers cannot update `intervention_parts`.
- Optitraite history (`optitraite_checks`) is read and written only through the server functions in `src/lib/optitraite.functions.ts` (caller's client proves the role, the visible concession and the robot; admin client touches the table), and the Super-Admin inspecting a client concession is refused there. Why: browser accounts have no grant on that table and its policies ignore the inspected concession.
- Preventive tracking is per farm: dates, kit numbers (1-12) and notes are written by the server function in `src/lib/preventifs.functions.ts` to `fermes` and to that farm's milking stations together (caller's client, Super-Admin inspection refused); the Préventifs page reads the farm row, and saving a preventive intervention calls the same function from the store. Why: one maintenance covers the whole farm, and the user manages the schema so there is no RPC to do both writes.
- Chat (`src/lib/chat.tsx`): its tables only via `chat.functions.ts`; live updates are a data-free Realtime broadcast to an HMAC topic. Why: table policies are too wide for browser grants.
- Farm, equipment and intervention deletions are server functions that re-check `droitsDe()` (`suppressions.server.ts`) and the typed confirmation; screens gate with `droitsSuppression()`. Why: a hidden button is not a permission.
- « IA Dépannage » (`assistant.server.ts`, `indexation.server.ts`): the server derives the concession and calls the `ia_*` SQL search and quota functions with the service role, the only role allowed to; documents stay on R2 and only their text is indexed; per-concession owner settings live in `concession_options`, writable by the Super-Admin only. Why: full-text indexes are not used under RLS, and concession admins can update `concessions` from the browser.

- PDF AI indexing uses an event-started App Workflow and tenant-scoped persistent queue, with leased page staging and atomic publication; no browser worker or per-chunk Gemini calls. Why: closing the page or failing a PDF must not lose progress or delete other documents.

- The generated Supabase client is never edited; network deadlines wrap its existing auth/PostgREST transports on device and only Supabase requests on server. Why: bound offline waits without changing Gemini deadlines or creating a second auth session.

- Deleting an equipment renames it with the « (supprimé) » suffix instead of removing the row; `useStore().equipements` lists active equipment, `tousEquipements` is for history, names, parts and warranties. Why: a real delete cascades to reports, and the user manages the schema so there is no deleted flag column.

- « Conseil de performance » is its own intervention type (`traite/conseil.ts`, `conseil.server.ts`): rights resolve through `droitsConseil()` (role default, Super-Admin override); Codial queue, preventive deadlines and failure statistics must exclude it with `horsConseil()` / `estConseil()`, while farm and robot histories keep it. Why: advice is not a repair and must not move any deadline.
