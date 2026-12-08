// The browser tests: a real browser against the local preview (scripts/dev-server.mjs), which
// plays Slice OS's part with made-up members. They start their own preview on its own port with
// its own empty database, so a preview you have open is left alone.
import { defineConfig } from "@playwright/test";

const PORT = 4177;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "*.spec.ts",
  // One browser at a time: the specs share the preview's one database.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    browserName: "chromium",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node scripts/dev-server.mjs --port ${PORT} --data .wrangler/e2e --fresh`,
    url: `http://127.0.0.1:${PORT}/__slice/kit/1/kit.css`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
