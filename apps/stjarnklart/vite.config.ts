import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { pushServiceWorker, PUSH_SW } from "@homelab/ui/vite";

export default defineConfig({
  root: "src/client",
  publicDir: path.resolve(__dirname, "public"),
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  plugins: [
    react(),
    tailwindcss(),
    pushServiceWorker(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Stjärnklart",
        short_name: "Stjärnklart",
        description: "Hitta himlen med egna ögon",
        start_url: "/",
        display: "standalone",
        // Black, so nothing lights up while the app opens in the dark.
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "stjarnklart-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" },
          { src: "stjarnklart-icon-180.png", sizes: "180x180", type: "image/png" },
        ],
      },
      workbox: { navigateFallbackDenylist: [/^\/api\//], globPatterns: ["**/*.{js,css,html,svg,woff2}"], importScripts: [PUSH_SW] },
    }),
  ],
  build: { outDir: path.resolve(__dirname, "dist/client"), emptyOutDir: true },
  server: { port: 5290, strictPort: true, proxy: { "/api/": "http://localhost:4300" } },
  test: { root: __dirname, include: ["src/**/*.test.{ts,tsx}"], environment: "node" },
});
