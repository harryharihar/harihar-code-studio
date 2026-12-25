import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The website calls /api, and Vite passes it to the same Node server the app uses.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:3020" } },
});
