import { defineConfig } from "@playwright/test";

// The tests in tests/built-site run against a site that is already built and
// served. scripts/test-built-search.mjs serves it and sets BUILT_SITE_URL.
const baseURL = process.env.BUILT_SITE_URL;
if (!baseURL) {
  throw new Error(
    "BUILT_SITE_URL is not set. Run `npm run test:search:built`; it serves dist/ and sets it.",
  );
}

export default defineConfig({
  testDir: "./tests/built-site",
  workers: 2,
  timeout: 60_000,
  use: {
    baseURL,
    timezoneId: "UTC",
    trace: "retain-on-failure",
  },
});
