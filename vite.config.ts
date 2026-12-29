// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { fileURLToPath } from "node:url";
import { workflowsPlugin } from "@lovable.dev/workflows-sdk/vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";

// Identifiant de cette construction : écrit dans le code et dans /version.json, pour signaler une nouvelle publication.
const VERSION_CONSTRUITE = Date.now().toString(36);

// Les PDF sont vectoriels : les modules HTML/SVG optionnels de jsPDF restent hors du client.
const MODULE_PDF_VIDE = fileURLToPath(new URL("./src/lib/pdf-optionnels-vides.ts", import.meta.url));
const versionPubliee = (): Plugin => ({
  name: "version-publiee",
  config: (_config, { command }) => ({ define: { __VERSION_APPLICATION__: JSON.stringify(command === "build" ? VERSION_CONSTRUITE : "") } }),
  generateBundle() {
    if (this.environment.name === "client") this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version: VERSION_CONSTRUITE }) });
  },
});

export default defineConfig({
  plugins: [workflowsPlugin(), versionPubliee()],
  vite: {
    resolve: {
      alias: {
        html2canvas: MODULE_PDF_VIDE,
        canvg: MODULE_PDF_VIDE,
        dompurify: MODULE_PDF_VIDE,
      },
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
