import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// Spike only: bake the shared owner's mnemonic into the build so the app and the Node
// replicas are the same owner (G5). Never do this in the real app.
const mnemonic = readFileSync(new URL("./data/owner.mnemonic", import.meta.url), "utf8").trim();

export default defineConfig({
  root: "app",
  plugins: [vue()],
  define: { __SPIKE_MNEMONIC__: JSON.stringify(mnemonic) },
  server: { port: 5173, strictPort: true },
  build: { outDir: "../dist", emptyOutDir: true, target: "es2023" },
  // Vite bug workaround, as in Evolu's vue-vite-pwa example.
  optimizeDeps: { exclude: ["@evolu/sqlite-wasm"] },
  clearScreen: false,
});
