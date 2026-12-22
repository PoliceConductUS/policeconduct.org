# Personnel training, pages 2 and up

## Overview

Static Astro page for the route `/personnel/{slug}/training/page/{page}/`. It renders each page of a person's courses after the first with `PersonnelTopicPage`.

## Interface

- `getStaticPaths()` returns params only, from `loadPersonnelTrainingPageStaticPaths`: pages 2 and up for each published person whose `training` row in `public.site_topic_page` has more than `PAGE_SIZE` records. Its topic routes come from intake's `site_topic_page`, which lists only published topic page_path rows (intake migration `20261222000000_site_topic_page_course_count.sql`). `[[...page].astro:return loadPersonnelTrainingPageStaticPaths();]`
- Renders `PersonnelTopicPage` (`src/components/PersonnelTopicPage.astro`) with `slug`, `topic="training"` and `currentPage`. `[[...page].astro:topic="training"]`

## Invariants

- The render throws when `slug` is missing or `page` is not a whole number of 2 or more; `PersonnelTopicPage` throws past the last page. `[[...page].astro:Invalid training page route]` `[../../../../../components/PersonnelTopicPage.astro:is past the last page]`

## Side Effects

- Reads the database through `withDb` in `src/lib/data/personnel.ts` and `src/lib/data/personnel-education.ts`. `[../../../../../lib/data/personnel.ts:export const loadPersonnelTrainingPageStaticPaths]`

## Verification

- Run: `npm run test:e2e`
