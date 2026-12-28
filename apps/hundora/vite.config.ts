import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  root: "src/client",
  publicDir: path.resolve(__dirname, "public"),
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Hundöra",
        short_name: "Hundöra",
        description: "En bokklubb för vänner",
        lang: "sv",
        start_url: "/",
        display: "standalone",
        background_color: "#0b5a43",
        theme_color: "#0b5a43",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" },
          { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      },
      workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/demo$/] },
    }),
  ],
  build: { outDir: path.resolve(__dirname, "dist/client"), emptyOutDir: true },
  server: { port: 5270, strictPort: true, proxy: { "/api/": "http://localhost:4100", "^/demo$": "http://localhost:4100" } },
  test: {
    root: __dirname,
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
