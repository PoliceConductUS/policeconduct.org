# State licensing authority page

## Overview

Static Astro page for the route `/[category]/licensing-authority/`. It loads the licensing authority of the state in the URL and renders its records with the shared `LicensingAuthorityRecords` component inside `PageShell`.

## Interface

- Route `/[category]/licensing-authority/`; route param `category`. No props are read. `[index.astro:Astro.params.category]`
- `getStaticPaths()` returns `loadStateAuthorityPaths()` from `#src/lib/data/licensing-authority.js` unchanged. It yields one path per row of `site_licensing_authority_page` whose `page_path` row (page_type `licensing_authority`) is published. `[index.astro:return loadStateAuthorityPaths();]` `[../../../lib/data/licensing-authority.tsand page.page_type = 'licensing_authority']`
- `loadStateAuthority` throws `Expected exactly one state licensing authority at <statePath>.` unless exactly one published authority matches the state path and its path is `<statePath>licensing-authority/`. `[../../../lib/data/licensing-authority.tsExpected exactly one state licensing authority at ${statePath}.]`
- The authority is reloaded on every render with `loadStateAuthority("/<category>/")`; records come from `loadAuthorityRecords(authority.id)`. `[index.astro:const records = await loadAuthorityRecords(authority.id);]`
- `pagePath` is `<authority.statePath>licensing-authority/`. `[index.astro:authority.statePath}licensing-authority/]`
- `PageShell` (`#src/layouts/PageShell.astro`) props: `title` (`<authority.name> | PoliceConduct.org`), `description`, `pagePath` and `canonicalUrl` (both `pagePath`), `heading` (`authority.name`), and `breadcrumbs` (state name linking to `authority.statePagePath`, then `Licensing authority` marked current). `authority.statePagePath` is the state's published `location` `page_path` path, or null; the state crumb is text when it is null. `[index.astro:href: authority.statePagePath ?? undefined,]` `[../../../lib/data/licensing-authority.ts/** The state's page_path path when its page is published, else null. */]` `[index.astro:{ label: "Licensing authority", current: true },]` `[index.astro:canonicalUrl={pagePath}]`
- `PageShell` prop `searchLocationPathIds` holds one id, `authority.locationPathId`: the authority's own `public.licensing_authority.location_path_id`. `[index.astro:searchLocationPathIds={[authority.locationPathId]}]`
- Actions slot: an `Official website` link to `authority.website` with `rel="noopener"`, only when `authority.website` is set. `[index.astro:{authority.website && (]`
- Body: a link to `<pagePath>data-annotations/` with the text `Source data annotations and downloads`; then `LicensingAuthorityRecords` (`#src/components/LicensingAuthorityRecords.astro`) with the loaded records spread as props; then `LicensingAuthorityExplanations` with the authority's explanations from `loadAuthorityExplanations(authority.id)`. `[index.astro:<LicensingAuthorityRecords {...records} />]` `[index.astro:<LicensingAuthorityExplanations explanations={explanations} />]`
- No pagination in this file.
- Subdirectory: [data-annotations](./data-annotations/_EGM.md) - data annotations pages and CSV download for the authority.

## Invariants

- The authority path is always `/<category>/`, built from the `category` param; no other param is used. `[index.astro:const authority = await loadStateAuthority(]`
- The description always reads `Licenses and license actions from <authority.name>.` `[index.astro:Licenses and license actions from]`
- The page contains no `throw` of its own. `[index.astro:loadStateAuthority(]`

## Side Effects

- Imports the global stylesheet `#src/styles/civic-ledger.css`. `[index.astro:import "#src/styles/civic-ledger.css";]`
- Build-time data loading only, through `loadStateAuthorityPaths`, `loadStateAuthority`, `loadAuthorityRecords` and `loadAuthorityExplanations`. No writes, network calls or client script in this file. `[index.astro:#src/lib/data/licensing-authority.js]`

## Verification

- Run: `npm run test:e2e`
