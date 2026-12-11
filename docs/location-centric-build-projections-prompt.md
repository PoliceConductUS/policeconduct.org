# Location-centric build projections

Build projections prepare display data for static pages so the website can reuse geographic counts and relationships during generation.

## Ownership and refresh

Intake owns schema, migrations, and data loading. See [Local Database](../README.md#local-database).

The website asks intake to refresh derived data with `scripts/refresh-build-projections.mjs`, which calls intake's `refresh_site_projections(as_of)` (`as_of` is `SITE_AS_OF`, or today). `npm run build` runs schema validation and this refresh before Astro generates pages. `npm run refresh:build-projections` runs the refresh separately against the configured database.

Agency location relationships and their referenced `location_path` rows must already exist. Intake's refresh does not create agency location identity from parallel address fields.

## Stored projections

- `public.location_path` holds exact geographic paths, display names, levels, and parent relationships.
- `public.page_path` lists every page the site builds, keyed by path, with its page type, record kind and id, state, last-modified date, and status (`published` or `aged_out`).
- The `public.site_*` views hold the display data and counts each page reads. Intake's `refresh_site_projections(as_of)` rebuilds `public.page_path` and the views.

The website writes none of these rows. Location views hold child locations or agencies, record counts, and map coordinates and bounds. Agency views hold agency identity, address, and location display fields. Report views hold the report's stored slug, incident date, location, and related personnel.

## Routes and loaders

Agency location identity comes from `public.agency.location_path_id` joined to `public.location_path`. Agency slugs are stored, required, and globally unique.

Projections supply route enumeration and display data. Page rendering must resolve the required entity from the exact database-backed path and stored slug. Route props and projection convenience fields do not replace that lookup.

The current URL shapes are documented in [Public URL Design](0006-url-design.md). Report URLs use the stored incident location, incident date, and report slug.

`src/lib/data/build-payloads.ts` loads location and report-summary payloads. Entity-specific loaders under `src/lib/data/` load agency, personnel, civil-case, and report data.

## Collections

Supported collections define their page sizes and sorting in their loaders and route pages. Paginated URLs use `/page/{number}/`; page 1 uses the collection root. Civil cases use `/civil-cases/` and `/civil-cases/page/{number}/`. The top-level personnel collection is not paginated.

Geographic pages use the browse links, metric links, and jump controls in `src/components/CivicIndexPage.astro`.

## Verification

`npm run validate:schema` checks the required database contract. `npm run validate` runs the repository's full validation chain. Build and redirect-generation commands are defined in `package.json`.
