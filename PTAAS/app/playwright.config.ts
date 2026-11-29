import { defineConfig, devices } from "@playwright/test";

/**
 * E2E de interface da landing, contra um servidor já rodando
 * (`npm run dev` ou `npm start`). Mude o endereço com PROFANUS_UI_BASE_URL.
 *
 *   npx playwright install chromium   # uma vez
 *   npm run test:ui
 */
export default defineConfig({
  testDir: "tests/ui",
  timeout: 45_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: process.env.PROFANUS_UI_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        locale: "pt-BR",
        // A cena 3D precisa de WebGL; no Chromium headless ele vem do SwiftShader.
        launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-gl=angle"] },
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    },
  ],
});
