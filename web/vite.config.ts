import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// La page est servie telle quelle par Apache : sa politique de sécurité voyage dans le fichier.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'";
const politique: Plugin = {
  name: "politique-de-securite",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
    { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head" },
    { tag: "meta", attrs: { name: "robots", content: "noindex" }, injectTo: "head" },
  ],
};

// L'application vit sous /app, sur le même domaine que le site public et l'API.
export default defineConfig(() => ({
  base: "/app/",
  plugins: [react(), politique],
  server: {
    fs: { allow: [".."] },
    proxy: { "/api": process.env["BOOKALVO_API"] ?? "http://127.0.0.1:8000" },
  },
  build: {
    outDir: "../api/public/app",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Certains hébergements ne connaissent pas l'extension .mjs et bloquent le fichier.
        assetFileNames: (f) =>
          f.names.some((n) => n.endsWith(".mjs")) ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]",
      },
    },
  },
}));
