import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const external = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = external ?? "http://127.0.0.1:3300";
const channel = process.env.PLAYWRIGHT_CHANNEL;

export default defineConfig({
  testDir: "../../tests/e2e",
  workers: 2,
  use: { baseURL, channel, trace: "retain-on-failure" },
  webServer: external ? undefined : {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3300",
    cwd: fileURLToPath(new URL("./", import.meta.url)),
    url: `${baseURL}/workspace`,
    reuseExistingServer: !process.env.CI,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
