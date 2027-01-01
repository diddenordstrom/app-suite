import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { PUSH_SW, pushServiceWorker } from "@homelab/ui/vite";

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
        name: "Recept",
        short_name: "Recept",
        description: "Hushållets egen kokbok och veckomeny",
        start_url: "/",
        display: "standalone",
        background_color: "#fcfbf8",
        theme_color: "#fcfbf8",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" },
          { src: "apple-touch-icon.png", sizes: "180x180", type: "image/png" },
        ],
      },
      workbox: {
        importScripts: [PUSH_SW],
        navigateFallbackDenylist: [/^\/api\//, /^\/oauth\//, /^\/mcp$/, /^\/\.well-known\//],
        // A picture seen once is there without a connection too; its address changes when it does.
        runtimeCaching: [{ urlPattern: /\/api\/recipes\/\d+\/picture/, handler: "CacheFirst", options: { cacheName: "pictures", expiration: { maxEntries: 200 }, cacheableResponse: { statuses: [200] } } }],
      },
    }),
  ],
  build: { outDir: path.resolve(__dirname, "dist/client"), emptyOutDir: true },
  server: { port: 5240, strictPort: true, proxy: { "/api/": "http://localhost:3800" } },
  test: {
    root: __dirname,
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
