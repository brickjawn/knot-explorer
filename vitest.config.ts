import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __PWA__: "false", __APP_VERSION__: JSON.stringify("test") },
  test: { globals: true, testTimeout: 120000 },
});
