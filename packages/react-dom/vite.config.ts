import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "node:crypto": fileURLToPath(new URL("./src/node-crypto-browser.ts", import.meta.url)),
    },
  },
});
