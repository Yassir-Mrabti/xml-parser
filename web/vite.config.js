import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import path from "node:path";

const projectRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const engineRoot = path.resolve(projectRoot, "manual-parser");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@engine": engineRoot,
    },
  },
  server: {
    fs: {
      allow: [projectRoot],
    },
  },
});