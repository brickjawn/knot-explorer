import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

/** The demo copy has no public/ files: drop the links that would point at them. */
function noPublicLinks(): Plugin {
  return {
    name: "no-public-links",
    transformIndexHtml: (html) => html.replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n?/g, ""),
  };
}

// Single-file build of the app: one index.html with the workers,
// fonts and the knot table inlined, and no service worker. Output: dist-single/index.html
export default defineConfig({
  base: "./",
  publicDir: false,
  define: { __PWA__: "false", __APP_VERSION__: JSON.stringify(`${pkg.version} demo (${new Date().toISOString().slice(0, 10)})`) },
  plugins: [noPublicLinks(), viteSingleFile()],
  build: { outDir: "dist-single", assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 4000 },
  worker: { format: "es" },
});
