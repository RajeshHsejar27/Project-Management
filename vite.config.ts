import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  root: path.resolve(__dirname, "frontend"),
  base: "./",
  plugins: [react()],
  build: {
    outDir: path.resolve(__dirname, "dist-react"),
    emptyOutDir: true
  },
  server: {
    // Strict port: fail loudly instead of silently moving to another port.
    // This keeps Vite, wait-on, and Electron all on the SAME port. If the
    // port is busy (e.g. a stale dev instance), the error tells you to kill
    // old processes or set a different VITE_PORT.
    port: Number(process.env.VITE_PORT) || 5173,
    strictPort: true
  }
});
