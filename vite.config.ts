import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const controllerTarget = process.env.CONTROLLER_URL || "http://localhost:8100";
const logsTarget = process.env.LOGS_URL || controllerTarget;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/state": {
        target: controllerTarget,
        changeOrigin: true,
      },
      "/logs": {
        target: logsTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
