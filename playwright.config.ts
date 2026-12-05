import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Carga .env.e2e si existe. Las variables ya definidas en el entorno
// (por ejemplo, los secretos de CI) no se sobrescriben.
function loadEnvFile(file: string) {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) return;

  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;

    const separator = text.indexOf("=");
    if (separator === -1) continue;

    const key = text.slice(0, separator).trim();
    const value = text.slice(separator + 1).trim();
    if (key && value && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(".env.e2e");

const baseURL = process.env.E2E_BASE_URL;

if (!baseURL) {
  throw new Error(
    "Define E2E_BASE_URL con la URL desplegada de la web (en .env.e2e o en el entorno), por ejemplo https://xxxx.execute-api.us-east-1.amazonaws.com",
  );
}

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
