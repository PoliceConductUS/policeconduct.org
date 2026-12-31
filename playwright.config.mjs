import { defineConfig } from "@playwright/test";

const {
  FORCE_COLOR: _forceColor,
  NO_COLOR: _noColor,
  ...webServerEnv
} = process.env;

const webServer =
  process.env.PLAYWRIGHT_SKIP_WEB_SERVER === "1"
    ? undefined
    : {
        command: "mise exec -- npm run dev -- --host 127.0.0.1 --port 4321",
        url: "http://127.0.0.1:4321",
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          ...webServerEnv,
          DISABLE_ASTRO_DEV_TOOLBAR: "1",
          FORMS_API_PROXY_TARGET:
            process.env.FORMS_API_PROXY_TARGET || "https://example.com",
          RECAPTCHA_SITE_KEY: process.env.RECAPTCHA_SITE_KEY || "test-site-key",
          PUBLIC_GA_MEASUREMENT_ID:
            process.env.PUBLIC_GA_MEASUREMENT_ID || "G-TEST000000",
        },
      };

export default defineConfig({
  testDir: "./tests/e2e",
  // Every worker shares one dev server and one database. Measured on the full
  // suite: 4 workers finish in about half the time of 2, and 6 or 8 are no
  // faster and time out single tests.
  workers: 4,
  timeout: 60_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:4321",
    timezoneId: "UTC",
    trace: "retain-on-failure",
  },
  webServer,
});
