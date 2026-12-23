import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// L'interface compilée est servie par Laravel, sur le même domaine que l'API.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/app/" : "/",
  plugins: [react()],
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
