// Runs the masthead search browser tests against a site that is already built:
// it serves the site directory as it is and never builds, so the tests use the
// Pagefind index that would be uploaded.
//
// Usage: node scripts/test-built-search.mjs [site-dir]   (default: dist)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { startStaticSiteServer } from "./static-site-server.mjs";

const HOST = "127.0.0.1";
const siteDir = path.resolve(process.argv[2] ?? "dist");
const REQUIRED_FILES = [
  "index.html",
  "pagefind/pagefind.js",
  "pagefind/pagefind-entry.json",
];

const missing = REQUIRED_FILES.filter(
  (file) => !existsSync(path.join(siteDir, file)),
);
if (missing.length > 0) {
  console.error(
    `No built site with a search index at ${siteDir}: missing ${missing.join(", ")}. Run \`npm run build\` first; this check does not build.`,
  );
  process.exit(1);
}

const server = await startStaticSiteServer({
  root: siteDir,
  host: HOST,
  port: 0,
});
const baseUrl = `http://${HOST}:${server.address().port}`;
console.log(`Serving ${siteDir} at ${baseUrl}`);

const stopServer = () =>
  new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });

const env = { ...process.env, BUILT_SITE_URL: baseUrl };
delete env.FORCE_COLOR;
delete env.NO_COLOR;

try {
  const playwright = spawn(
    "mise",
    [
      "exec",
      "--",
      "node",
      "node_modules/playwright/cli.js",
      "test",
      "--config",
      "playwright.built-site.config.ts",
    ],
    { env, stdio: "inherit" },
  );
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => playwright.kill(signal));
  }
  process.exitCode = await new Promise((resolve, reject) => {
    playwright.once("error", reject);
    playwright.once("exit", (code, signal) => {
      // A run a signal stopped did not finish, so it must not count as a pass.
      if (signal) {
        console.error(`Playwright exited with ${signal}`);
        resolve(1);
        return;
      }
      resolve(code ?? 1);
    });
  });
} finally {
  await stopServer();
}
