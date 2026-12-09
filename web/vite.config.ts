import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 127.0.0.1, not "localhost": Node may resolve localhost to IPv6 (::1) while the backend listens on IPv4.
const BACKEND = "http://127.0.0.1:8000";

// Media requests are proxied in mock mode too: with the backend running, real videos and
// thumbnails appear; without it, the UI falls back to its placeholders.
const proxy = {
  "/api": { target: BACKEND, changeOrigin: true },
  "/videos": { target: BACKEND, changeOrigin: true },
  "/thumbs": { target: BACKEND, changeOrigin: true },
};

export default defineConfig({
  base: "/",
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, proxy },
  preview: { host: "127.0.0.1", port: 4173, proxy },
  build: { outDir: "dist", emptyOutDir: true },
});
