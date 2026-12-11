import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const target = process.env.RUSHDESK_URL ?? "http://localhost:52773";

export default defineConfig({
  base: "/rushdesk/",
  plugins: [react()],
  server: {
    port: 5173,
    // /mnt/d is DrvFs under WSL2, where file events do not arrive: watch by polling.
    watch: { usePolling: true, interval: 300 },
    proxy: { "/api/rushdesk": { target, changeOrigin: false } },
  },
  build: { outDir: "dist", assetsDir: "assets", sourcemap: false, chunkSizeWarningLimit: 700 },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/setup.ts"],
    css: false,
  },
});
