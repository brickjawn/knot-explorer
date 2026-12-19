import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Single-file build of the calibration page. Output: dist-bench/bench.html
export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [viteSingleFile()],
  build: { outDir: "dist-bench", rollupOptions: { input: "bench.html" } },
  worker: { format: "es" },
});
