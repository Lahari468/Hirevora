import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { resolveApiBaseUrl } from "./src/config/apiUrl.js";
import { resolveApiTimeout } from "./src/config/apiTimeout.js";

const frontendDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, frontendDir, "");
  resolveApiBaseUrl(mode, env.VITE_API_URL);
  resolveApiTimeout(env.VITE_API_TIMEOUT, mode);

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        "/api": {
          target: "http://localhost:5000",
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: "dist",
      sourcemap: true,
    },
  };
});
