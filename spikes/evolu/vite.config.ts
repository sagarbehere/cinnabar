import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Spike only: bake the shared owner's mnemonic into the build so the app and the Node
// replicas are the same owner (G5). Never do this in the real app.
const mnemonic = readFileSync(new URL("./data/owner.mnemonic", import.meta.url), "utf8").trim();

export default defineConfig({
  root: "app",
  plugins: [
    vue(),
    // G3: installable PWA (manifest + service worker caching the app shell). Only for PWA=1 builds.
    ...(process.env.PWA
      ? [
          VitePWA({
            registerType: "autoUpdate",
            injectRegister: "auto",
            manifest: { name: "Todos spike", short_name: "Todos", display: "standalone", start_url: "./", theme_color: "#FBFAF7", background_color: "#FBFAF7" },
            workbox: { globPatterns: ["**/*.{js,css,html,wasm}"], maximumFileSizeToCacheInBytes: 4_000_000, cleanupOutdatedCaches: true, clientsClaim: true },
          }),
        ]
      : []),
  ],
  define: { __SPIKE_MNEMONIC__: JSON.stringify(mnemonic) },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true, allowedHosts: [".trycloudflare.com"] },
  build: { outDir: "../dist", emptyOutDir: true, target: "es2023" },
  // Vite bug workaround, as in Evolu's vue-vite-pwa example.
  optimizeDeps: { exclude: ["@evolu/sqlite-wasm"] },
  clearScreen: false,
});
