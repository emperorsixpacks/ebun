import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// envDir ".." so VITE_* values live in the repo-root .env next to everything else.
export default defineConfig({ plugins: [react()], envDir: "..", server: { allowedHosts: true } });
