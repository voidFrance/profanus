import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "static",
  site: "https://profanus.com.br",
  build: {
    format: "directory",
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
