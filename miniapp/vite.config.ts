import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Reads miniapp/.env (Vite's default). Only VITE_* values are exposed to the browser.
export default defineConfig({ plugins: [react()], server: { allowedHosts: true } });
