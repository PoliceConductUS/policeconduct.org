# Federal agency personnel page (`src/pages/federal/[slug]/personnel`)

## Overview

Astro dynamic page for the routes `/federal/{slug}/personnel/`, one per federal agency whose `personnel/` topic row in `public.page_path` is `published`. It reloads the agency and its topic row, builds the `personnel` topic model for that agency and hands it to one shared component. The page has no pagination, no form and no client script of its own.

## Interface

- Route `/federal/{slug}/personnel/`: `getStaticPaths` returns `loadFederalAgencyStaticPathsForTopic("personnel")` from `src/lib/data/federal-agencies.js`: one path per federal agency whose `personnel/` topic row in `public.page_path` is `published`, with the single param `slug` taken from the federal agency's page path and no props. `[index.astro:return loadFederalAgencyStaticPathsForTopic("personnel");]`
- The only route param is `slug`. `[index.astro:const { slug } = Astro.params;]`
- The render reloads the agency with `loadFederalAgencyTopicPage(slug, "personnel")` from `src/lib/data/federal-agencies.js`. `[index.astro:const federalAgency = await loadFederalAgencyTopicPage(slug, "personnel");]`
- Builds the page model with `buildFederalAgencyDetailTopicIndexModel` from `src/lib/data/federal-agencies.js`, passing the loaded agency and a topic key. `[index.astro:const model = buildFederalAgencyDetailTopicIndexModel(]`
- The topic key passed to the model builder is the fixed string `personnel`. `[index.astro:"personnel"]`
- Renders `CivicAgencyHierarchyPage` from `src/components/CivicAgencyHierarchyPage.astro` with the props `model` and `site` (`Astro.site`). `[index.astro:<CivicAgencyHierarchyPage model={model} site={Astro.site} />]`

## Invariants

- The render throws when the `slug` param is missing. `[index.astro:throw new Error("Federal personnel route is missing slug.");]`
- The render throws when the federal agency has no `published` topic row in `public.page_path` whose path is exactly `/federal/{slug}/personnel/`. ``[../../../../lib/data/federal-agencies.ts:`Federal agency topic route ${path} has no published page_path row.`,]``
- Route identity is carried only by the `slug` param; `getStaticPaths` passes no props. `[../../../../lib/data/federal-agencies.ts:return { params: { slug: parts[1] } };]`

## Side Effects

- Calls `loadFederalAgencyStaticPathsForTopic()` in `getStaticPaths` and `loadFederalAgencyTopicPage()` for each rendered page; any data access happens inside those loaders. `[index.astro:loadFederalAgencyTopicPage,]`

## Verification

- Run: `npm run build`
