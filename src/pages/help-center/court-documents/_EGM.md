# Court documents help page

## Overview

Static Astro page for the route `/help-center/court-documents/`. It tells visitors how to get a missing complaint from PACER and share it on CourtListener with RECAP. The text is fixed; the page reads no database rows of its own (the shared layout reads the page's identity).

## Interface

- Route `/help-center/court-documents/`, from `index.astro`; no `getStaticPaths` and no route params. `[index.astro:const pagePath = "/help-center/court-documents/";]`
- Layout: `PageShell` with `title`, `description`, `pagePath`, `canonicalUrl`, `structuredData`, `breadcrumbs`, `heading` and `lede`. `[index.astro:import PageShell from "#src/layouts/PageShell.astro";]`
- Title `Help Us Get Court Documents | PoliceConduct.org`; heading `Help Us Get Court Documents`. `[index.astro:heading="Help Us Get Court Documents"]`
- Structured data: one `buildWebPage` object. `[index.astro:const structuredData = buildWebPage({]`
- Breadcrumbs: `Home` (`/`), `Help Center` (`/help-center/`), `Court documents` (current). `[index.astro:{ label: "Court documents", href: pagePath, current: true },]`
- Body: six `section.py-vh-2` blocks, each with an unnumbered `h2.ipc-section-title`: "What is a complaint?", "Why some complaints are missing", "Share what you buy: install RECAP", "Get a missing complaint", "What it costs", "Prefer to give money?". `[index.astro:<h2 class="ipc-section-title mb-3">What it costs</h2>]`
- External links, each with `target="_blank"`, `rel="noopener noreferrer"`, visible text ending "(external)" and an `aria-label` ending "(external link, opens in a new tab)": `https://free.law/recap/`, `https://www.courtlistener.com/`, `https://pacer.uscourts.gov/register-account`, `https://pacer.uscourts.gov/pacer-pricing-how-fees-work`. `[index.astro:aria-label="Get RECAP (external link, opens in a new tab)"]`
- Internal links: `/civil-cases/` and `/donate/`, both in the same tab. `[index.astro:<a href="/donate/">Donate</a>]`

## Invariants

- The page states no fee amount; it links to PACER's pricing page instead. `[index.astro:See PACER's prices (external)]`
- The page does not say that documents are checked or verified.
- `pagePath` feeds `pagePath`, `canonicalUrl`, the current breadcrumb and the structured-data `pageUrl`. `[index.astro:canonicalUrl={pagePath}]`

## Side Effects

- None

## Verification

- Run: `npm run test:e2e` (`tests/e2e/content-pages-smoke.spec.ts` checks the heading, the links and that `main` has no "$" or "cents"). `[../../../../tests/e2e/content-pages-smoke.spec.ts:path: "/help-center/court-documents/",]`
- Run: `node --test scripts/public-claims.test.mjs` (finds no verification claim). `[../../../../scripts/public-claims.test.mjs:"help-center/court-documents",]`
