import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: "src/web",
  // Expose VITE_ prefixed env vars to the browser
  envDir: "../../",
  build: {
    outDir: "../../dist/web",
  },
});
