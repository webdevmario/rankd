import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(__dirname),
      // Next swaps this in for server code; outside Next the real module throws on import.
      "server-only": resolve(__dirname, "node_modules/server-only/empty.js"),
    },
  },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    // Page tests ask for jsdom with a comment on their first line.
    environment: "node",
    globalSetup: ["test/global-setup.ts"],
    setupFiles: ["test/setup.ts"],
    unstubGlobals: true,
    restoreMocks: true,
  },
});
