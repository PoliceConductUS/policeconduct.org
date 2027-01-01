// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { stagePersonnelPhotos } from "./src/lib/personnel-photos.js";
import { releaseId } from "./src/lib/release-id.js";
import { loadEnv } from "vite";

import { sentryAstro } from "@sentry/astro/integration";
import { buildSitemapLastmodMap } from "./src/lib/sitemap-lastmod.js";

/**
 * @param {string} value
 * @param {string} name
 */
function requireNonEmptyString(value, name) {
  if (typeof value !== "string") {
    throw new Error(`${name} must be set.`);
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    throw new Error(`${name} must be a non-empty string.`);
  }

  return trimmed;
}

const formsApiProxyTarget = (process.env.FORMS_API_PROXY_TARGET || "").trim();
// Dev-only proxy target for astro dev. Production form submits use relative
// /api/* routes on the deployed site domain and do not require this variable.
const mode = process.env.NODE_ENV ?? "development";
const env = loadEnv(mode, process.cwd(), "");
const sentryEnvironment = requireNonEmptyString(
  env.PUBLIC_SENTRY_ENVIRONMENT,
  "PUBLIC_SENTRY_ENVIRONMENT",
);
const sentryDsn = requireNonEmptyString(
  env.PUBLIC_SENTRY_DSN,
  "PUBLIC_SENTRY_DSN",
);
const sentryOrg = (env.SENTRY_ORG || "").trim();
const sentryProject = (env.SENTRY_PROJECT || "").trim();
const sentryAuthToken = (env.SENTRY_AUTH_TOKEN || "").trim();
const recaptchaSiteKey = (env.RECAPTCHA_SITE_KEY || "").trim();
const gaMeasurementId = (env.PUBLIC_GA_MEASUREMENT_ID || "").trim();
// Only a production release build is given the auth token (see
// scripts/build-release.mjs), so its presence is what turns the upload on.
const shouldUploadSentrySourcemaps = Boolean(
  sentryOrg && sentryProject && sentryAuthToken,
);
const SITEMAP_EXCLUDED_PATHS = new Set([
  "/404/",
  "/about/contact/",
  "/civil-cases/new/",
  "/civil-cases/suggest-edit/",
  "/agency/new/",
  "/agency/suggest-edit/",
  "/legal-notice/data-subject-access-request/",
  "/personnel/new/",
  "/personnel/suggest-edit/",
  "/report/new/",
  "/status/",
  "/verify/",
]);
let sitemapLastmodMapPromise;

const getSitemapLastmodMap = () => {
  sitemapLastmodMapPromise ??= buildSitemapLastmodMap();
  return sitemapLastmodMapPromise;
};

// https://astro.build/config
export default defineConfig({
  site: "https://www.policeconduct.org",
  devToolbar: {
    enabled: process.env.DISABLE_ASTRO_DEV_TOOLBAR !== "1",
  },
  build: {
    concurrency: 8,
    inlineStylesheets: "never",
  },
  // Scope component styles with short `astro-<hash>` class markers wrapped in
  // `:where()` rather than the default `data-astro-cid-<hash>` attributes.
  // Same zero specificity as the default, but far fewer bytes per element —
  // meaningful across the ~150k statically rendered personnel pages.
  scopedStyleStrategy: "where",
  vite: {
    optimizeDeps: {
      include: [
        "@sentry/astro",
        "aos",
        "bootstrap/js/dist/collapse",
        "bootstrap/js/dist/scrollspy",
        "bootstrap/js/dist/tab",
        "leaflet",
      ],
    },
    define: {
      "import.meta.env.RECAPTCHA_SITE_KEY": JSON.stringify(recaptchaSiteKey),
      "import.meta.env.PUBLIC_GA_MEASUREMENT_ID":
        JSON.stringify(gaMeasurementId),
      "import.meta.env.PUBLIC_SENTRY_DSN": JSON.stringify(sentryDsn),
      "import.meta.env.PUBLIC_SENTRY_ENVIRONMENT":
        JSON.stringify(sentryEnvironment),
      // The browser reports the release ID, the same name the sourcemap
      // upload gives its Sentry release.
      "import.meta.env.PUBLIC_SENTRY_RELEASE": JSON.stringify(releaseId),
    },
    build: {
      sourcemap: "hidden",
    },
    server: {
      watch: {
        ignored: ["**/.worktrees/**"],
      },
      proxy: {
        "/api": {
          target: formsApiProxyTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
  },
  integrations: [
    {
      name: "intake-personnel-photos",
      hooks: {
        "astro:config:setup": async ({ command }) => {
          if (command === "dev") await stagePersonnelPhotos();
        },
        "astro:build:start": async () => {
          await stagePersonnelPhotos();
        },
      },
    },
    sitemap({
      entryLimit: 45000,
      filter: (page) => {
        const pathname = new URL(page).pathname;
        return (
          !SITEMAP_EXCLUDED_PATHS.has(pathname) &&
          !pathname.split("/").includes("data-annotations")
        );
      },
      serialize: async (item) => {
        const lastmodMap = await getSitemapLastmodMap();
        const pathname = new URL(item.url).pathname;
        const lastmod = lastmodMap.get(pathname);
        if (!lastmod) {
          return item;
        }
        return {
          ...item,
          lastmod,
        };
      },
    }),
    sentryAstro({
      telemetry: false,
      enabled: {
        client: true,
        server: false,
      },
      ...(sentryOrg ? { org: sentryOrg } : {}),
      ...(sentryProject ? { project: sentryProject } : {}),
      ...(sentryAuthToken ? { authToken: sentryAuthToken } : {}),
      release: { name: releaseId },
      sourcemaps: shouldUploadSentrySourcemaps
        ? {
            assets: ["dist/_astro/**/*"],
          }
        : {
            upload: false,
            injectDebugIds: false,
          },
    }),
  ],
});
