import { defineConfig, type Plugin } from "vite";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const appVersion = `${pkg.version} (${new Date().toISOString().slice(0, 10)})`;

/**
 * Emits sw.js with the precache list of this build. Every emitted file is
 * cached except the bench page and source maps; public/ files are added by name.
 * The cache version is a hash of the file list, so any change makes a new cache.
 */
function serviceWorker(): Plugin {
  return {
    name: "knot-explorer-sw",
    apply: "build",
    generateBundle(_, bundle) {
      // index.html is emitted after this hook, so it is named here; .woff fallbacks are
      // skipped because every browser with service workers reads .woff2
      const emitted = Object.keys(bundle).filter((f) => !f.endsWith(".map") && !f.endsWith(".woff"));
      const pub = readdirSync("public").filter((f) => f !== "og.png" && !f.startsWith("."));
      const files = ["./", "index.html", ...new Set([...emitted, ...pub])].sort();
      const version = createHash("sha256").update(files.join("\n")).update(appVersion).digest("hex").slice(0, 12);
      const src = readFileSync("scripts/sw-template.js", "utf8")
        .replace("__VERSION__", JSON.stringify(version))
        .replace("__FILES__", JSON.stringify(files));
      this.emitFile({ type: "asset", fileName: "sw.js", source: src });
    },
  };
}

// base is set for GitHub Pages at https://brickjawn.github.io/knot-explorer/
export default defineConfig({
  base: "/knot-explorer/",
  define: { __PWA__: "true", __APP_VERSION__: JSON.stringify(appVersion) },
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [serviceWorker()],
});
