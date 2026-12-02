import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// GitHub Pages serves the site under /<repo>/; the desktop app and dev server use the root.
export default defineConfig({
  base: process.env.ZS_BASE || "/",
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5183,
    strictPort: false,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
