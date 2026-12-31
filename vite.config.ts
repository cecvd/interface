import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const controllerTarget = process.env.CONTROLLER_URL || "http://localhost:8100";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/state": {
        target: controllerTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
