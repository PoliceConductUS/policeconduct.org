import { withDb } from "#src/lib/db.js";
import { createSatteriMarkdownProcessor } from "@astrojs/markdown-satteri";
import { explanationAnchor } from "#src/lib/data/licensing.js";

export type StateAuthority = {
  id: string;
  name: string;
  abbreviation: string | null;
  website: string | null;
  statePath: string;
  /** The state's page_path path when its page is published, else null. */
  statePagePath: string | null;
  stateName: string;
  path: string;
  /** The authority's own location_path_id (licensing_authority.location_path_id). */
  locationPathId: string;
};
export type AuthorityRecords = {
  licenses: { licenseType: string; status: string | null; count: number }[];
  actions: { action: string; count: number; latestDate: string | null }[];
  // License actions with a case number, document or decision detail, newest
  // first, from site_licensing_authority_license_action: one row per license
  // action, with every license of the person it is on.
  actionDetails: {
    id: string;
    personnelName: string;
    personnelPath: string | null;
    licenseTypes: string[];
    action: string;
    actionDate: string | null;
    endDate: string | null;
    caseNumber: string | null;
    documentUrl: string | null;
    allegation: string | null;
    violation: string | null;
    finding: string | null;
    chiefAction: string | null;
    sanction: string | null;
  }[];
};

export const requireStateAuthority = (
  rows: StateAuthority[],
  statePath: string,
): StateAuthority => {
  if (
    rows.length !== 1 ||
    rows[0].statePath !== statePath ||
    !/^\/[^/]+\/$/.test(statePath) ||
    rows[0].path !== `${statePath}licensing-authority/`
  ) {
    throw new Error(
      `Expected exactly one state licensing authority at ${statePath}.`,
    );
  }
  return rows[0];
};

// An authority route is built exactly when its page_path row (page_type
// 'licensing_authority') is published; the view supplies the page fields.
const authoritySelect = `select authority.licensing_authority_id as id,
  authority.name, authority.abbreviation, authority.website,
  authority.state_path as "statePath", authority.state_name as "stateName",
  page.path, state_page.path as "statePagePath",
  la.location_path_id as "locationPathId"
  from public.site_licensing_authority_page authority
  join public.licensing_authority la
    on la.id = authority.licensing_authority_id
  join public.page_path page
    on page.entity_kind = 'LicensingAuthority'
   and page.entity_id = authority.licensing_authority_id
   and page.page_type = 'licensing_authority'
   and page.status = 'published'
   and page.path = authority.path
  left join public.page_path state_page
    on state_page.path = authority.state_path
   and state_page.page_type = 'location'
   and state_page.status = 'published'`;

export const loadStateAuthority = async (statePath: string) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<StateAuthority>(
          `${authoritySelect} where authority.state_path = $1`,
          [statePath],
        )
      ).rows,
  );
  return requireStateAuthority(rows, statePath);
};

export const loadStateAuthorityLink = async (statePath: string) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<StateAuthority>(
          `${authoritySelect} where authority.state_path = $1`,
          [statePath],
        )
      ).rows,
  );
  if (!rows.length) return null;
  return requireStateAuthority(rows, statePath).path;
};

export const loadStateAuthorityPaths = async () => {
  const rows = await withDb(
    async (client) =>
      (await client.query<StateAuthority>(authoritySelect)).rows,
  );
  return rows.map((authority) => {
    requireStateAuthority(
      rows.filter((row) => row.statePath === authority.statePath),
      authority.statePath,
    );
    return { params: { category: authority.statePath.split("/")[1] } };
  });
};

export const loadAuthorityRecords = async (
  authorityId: string,
): Promise<AuthorityRecords> =>
  withDb(async (client) => {
    const counts = (
      await client.query<{
        rowKind: string;
        typeName: string;
        status: string | null;
        count: number;
        latestDate: string | null;
      }>(
        `
    select c.row_kind as "rowKind", c.type_name as "typeName", c.status,
      c.record_count as count, c.latest_date::text as "latestDate"
    from public.site_licensing_authority_count c
    join public.site_licensing_authority_page authority
      on authority.path = c.authority_path
    where authority.licensing_authority_id = $1`,
        [authorityId],
      )
    ).rows;
    const licenses = counts
      .filter((row) => row.rowKind === "license")
      .map((row) => ({
        licenseType: row.typeName,
        status: row.status,
        count: row.count,
      }));
    const actions = counts
      .filter((row) => row.rowKind === "license_action")
      .map((row) => ({
        action: row.typeName,
        count: row.count,
        latestDate: row.latestDate,
      }));
    const actionDetails = (
      await client.query<AuthorityRecords["actionDetails"][number]>(
        `
    select action.id, concat_ws(' ', p.first_name, p.middle_name, p.last_name, p.suffix) as "personnelName",
      person_page.path as "personnelPath", action.license_types as "licenseTypes", action.action,
      action.action_date::text as "actionDate", action.end_date::text as "endDate",
      action.case_number as "caseNumber", action.document_url as "documentUrl",
      action.allegation, action.violation, action.finding,
      action.chief_action as "chiefAction", action.sanction
    from public.site_licensing_authority_license_action action
    join public.personnel p on p.id = action.personnel_id
    left join public.page_path person_page
      on person_page.entity_kind = 'Personnel'
     and person_page.entity_id = action.personnel_id
     and person_page.page_type = 'personnel'
     and person_page.status = 'published'
    where action.licensing_authority_id = $1
    order by action.action_date desc nulls last, action.id`,
        [authorityId],
      )
    ).rows;
    const collator = new Intl.Collator("en", { sensitivity: "base" });
    licenses.sort(
      (a, b) =>
        collator.compare(a.licenseType, b.licenseType) ||
        collator.compare(a.status ?? "", b.status ?? ""),
    );
    actions.sort((a, b) => collator.compare(a.action, b.action));
    return { licenses, actions, actionDetails };
  });

export type AuthorityExplanation = {
  id: string;
  anchor: string;
  heading: string;
  bodyHtml: string;
  citations: { citation: string; url: string }[];
};

// The explanations a source wrote about this authority, in sort_order, with
// each markdown body rendered by Astro's markdown renderer.
export const loadAuthorityExplanations = async (
  authorityId: string,
): Promise<AuthorityExplanation[]> => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{
          id: string;
          heading: string;
          body: string;
          citations: { citation: string; url: string }[];
        }>(
          `
            select id, heading, body, citations
            from public.licensing_authority_explanation
            where licensing_authority_id = $1
            order by sort_order, id
          `,
          [authorityId],
        )
      ).rows,
  );
  if (!rows.length) return [];
  const renderer = await createSatteriMarkdownProcessor();
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      anchor: explanationAnchor(row.id),
      heading: row.heading,
      bodyHtml: (await renderer.render(row.body)).code,
      citations: row.citations,
    })),
  );
};
