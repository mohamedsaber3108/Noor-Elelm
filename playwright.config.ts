import { defineConfig, devices } from "@playwright/test";

// The app is started by the tester (build + start on 127.0.0.1:8787); no webServer here.
export default defineConfig({
  testDir: "e2e",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
