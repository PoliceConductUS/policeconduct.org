import assert from "node:assert/strict";
import { withDb } from "../src/lib/db.js";

await withDb(async (client) => {
  const { rows } = await client.query(`
    select
      page.review_id,
      page.title as page_title,
      report.title as report_title,
      not exists (
        select 1
        from public.site_report_personnel person
        join public.review_personnel link on link.id = person.review_personnel_id
        join public.agency_personnel assignment on assignment.id = link.agency_personnel_id
        where person.review_id = page.review_id
          and person.assignment_title is distinct from assignment.title
      ) as personnel_titles_match
    from public.site_report_page page
    join public.reviews report on report.id = page.review_id
    join public.page_path report_path
      on report_path.page_type = 'report'
     and report_path.entity_kind = 'Review'
     and report_path.entity_id = page.review_id
     and report_path.status = 'published'
  `);
  assert.ok(rows.length > 0, "No published report pages checked.");
  for (const row of rows) {
    assert.equal(
      row.page_title,
      row.report_title,
      "Report page view must preserve the report title, not a personnel title.",
    );
    assert.ok(
      row.personnel_titles_match,
      "Personnel titles must stay separate.",
    );
  }
  console.log(
    `Verified report and personnel titles in ${rows.length} published report pages.`,
  );
});
