import { withDb } from "#src/lib/db.js";
import { PAGE_SIZE } from "#src/lib/pagination.js";
import type { PersonnelSummary } from "./types.js";

const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

const compareNullable = (left?: string | null, right?: string | null) =>
  nameCollator.compare(left || "", right || "");

export const loadPersonnelSummaries = async (): Promise<PersonnelSummary[]> => {
  // site_personnel_listing holds the people the intake view lists on
  // /personnel/: a published person page and a Current row at an agency with a
  // page. The agency named for each person is the headline agency.
  const officers: {
    id: string;
    slug: string;
    path: string;
    first_name: string;
    last_name: string | null;
    suffix: string | null;
    agency_name: string;
  }[] = await withDb(
    async (client) =>
      (
        await client.query(
          `
            select listing.personnel_id as id, listing.slug, listing.path,
                   listing.first_name, listing.last_name, listing.suffix,
                   listing.headline_agency_name as agency_name
            from public.site_personnel_listing listing
          `,
        )
      ).rows,
  );

  const summaries: PersonnelSummary[] = officers.map((officer) => ({
    id: officer.id,
    slug: officer.slug,
    path: officer.path,
    lastName: officer.last_name || "",
    firstName: officer.first_name,
    nameSuffix: officer.suffix || null,
    agencyName: officer.agency_name,
  }));

  summaries.sort((a, b) => {
    const lastNameCompare = nameCollator.compare(a.lastName, b.lastName);
    if (lastNameCompare !== 0) {
      return lastNameCompare;
    }
    const firstNameCompare = nameCollator.compare(a.firstName, b.firstName);
    if (firstNameCompare !== 0) {
      return firstNameCompare;
    }
    const suffixCompare = compareNullable(a.nameSuffix, b.nameSuffix);
    if (suffixCompare !== 0) {
      return suffixCompare;
    }
    return compareNullable(a.id, b.id);
  });

  return summaries;
};

// Listed personnel per state, from the intake view site_personnel_state_count:
// each listed person counts once, under the state of the agency on their
// latest-started current assignment (the same rule loadPersonnelSummaries
// lists by).
export const loadPersonnelCountsByStatePath = async (): Promise<
  Map<string, number>
> => {
  const rows: { state_path: string; listed_personnel_count: number }[] =
    await withDb(
      async (client) =>
        (
          await client.query(
            `select state_path, listed_personnel_count
             from public.site_personnel_state_count`,
          )
        ).rows,
    );
  return new Map(
    rows.map((row) => [row.state_path, row.listed_personnel_count]),
  );
};

// A person route is built exactly when the person's page_path row (page_type
// 'personnel') is published. The route param is the slug segment of that
// stored path.
export const loadPersonnelStaticPaths = async (): Promise<
  { params: { slug: string } }[]
> => {
  const rows: { path: string }[] = await withDb(
    async (client) =>
      (
        await client.query(
          `select page.path
           from public.page_path page
           where page.page_type = 'personnel'
             and page.entity_kind = 'Personnel'
             and page.status = 'published'
           order by page.path`,
        )
      ).rows,
  );
  return rows.map(({ path }) => {
    const parts = path.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0] !== "personnel") {
      throw new Error(`Personnel page path ${path} is malformed.`);
    }
    return { params: { slug: parts[1] } };
  });
};

export type PersonnelTopicKind = "reports" | "civil-cases" | "training";

// Topic routes come from intake's site_topic_page, which lists only published
// topic page_path rows (intake migration 20261222000000_site_topic_page_course_count);
// the join keeps topics of published persons.
export const loadPersonnelTopicStaticPaths = async (): Promise<
  { params: { slug: string; topic: PersonnelTopicKind } }[]
> => {
  const rows: { scope_path: string; topic: string }[] = await withDb(
    async (client) =>
      (
        await client.query(
          `select topic.scope_path, topic.topic
           from public.site_topic_page topic
           join public.page_path person
             on person.page_type = 'personnel'
            and person.entity_kind = 'Personnel'
            and person.path = topic.scope_path
            and person.status = 'published'
           where topic.scope_kind = 'personnel'
           order by topic.path`,
        )
      ).rows,
  );
  return rows.map(({ scope_path, topic }) => {
    const parts = scope_path.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0] !== "personnel") {
      throw new Error(`Personnel page path ${scope_path} is malformed.`);
    }
    if (
      topic !== "reports" &&
      topic !== "civil-cases" &&
      topic !== "training"
    ) {
      throw new Error(`Personnel topic ${topic} is not a known topic.`);
    }
    return { params: { slug: parts[1], topic } };
  });
};

// Pages 2 and up of each person's training page, counted from the stored
// record count. Page 1 is the topic route.
export const loadPersonnelTrainingPageStaticPaths = async (): Promise<
  { params: { slug: string; page: string } }[]
> => {
  const rows: { scope_path: string; record_count: number }[] = await withDb(
    async (client) =>
      (
        await client.query(
          `select topic.scope_path, topic.record_count
           from public.site_topic_page topic
           join public.page_path person
             on person.page_type = 'personnel'
            and person.entity_kind = 'Personnel'
            and person.path = topic.scope_path
            and person.status = 'published'
           where topic.scope_kind = 'personnel'
             and topic.topic = 'training'
             and topic.record_count > $1
           order by topic.path`,
          [PAGE_SIZE],
        )
      ).rows,
  );
  return rows.flatMap(({ scope_path, record_count }) => {
    const parts = scope_path.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0] !== "personnel") {
      throw new Error(`Personnel page path ${scope_path} is malformed.`);
    }
    const lastPage = Math.ceil(Number(record_count) / PAGE_SIZE);
    return Array.from({ length: lastPage - 1 }, (_, index) => ({
      params: { slug: parts[1], page: String(index + 2) },
    }));
  });
};

// A report or civil case is a link when its own page_path row, joined on
// entity_kind, entity_id and its page_type, is published; path is null
// otherwise and the row renders as text.
const personnelReportsSql = `
  select r.id, r.title, r.incident_date, r.path
  from (
    select distinct on (srp.review_id)
      srp.review_id as id,
      srp.report_title as title,
      srp.incident_date::text as incident_date,
      page.path
    from public.site_report_personnel srp
    left join public.page_path page
      on page.page_type = 'report'
     and page.entity_kind = 'Review'
     and page.entity_id = srp.review_id
     and page.status = 'published'
    where srp.personnel_path = $1
    order by srp.review_id
  ) r
  order by r.incident_date desc, r.title asc, r.id
`;

const personnelCivilCasesSql = `
  select scope.civil_case_id as id, scope.title, scope.cause_number,
         scope.court, scope.filed_date::text as filed_date,
         scope.date_terminated::text as date_terminated,
         page.path
  from public.site_civil_case_scope scope
  left join public.page_path page
    on page.page_type = 'civil_case'
   and page.entity_kind = 'CivilCase'
   and page.entity_id = scope.civil_case_id
   and page.status = 'published'
  where scope.scope_path = $1
    and scope.scope_level = 'personnel'
  order by scope.filed_date desc, scope.title asc, scope.cause_number asc
`;

export type PersonnelReportRow = {
  id: string;
  title: string;
  incident_date: string;
  path: string | null;
};

export type PersonnelCivilCaseRow = {
  id: string;
  title: string;
  cause_number: string | null;
  court: string | null;
  filed_date: string;
  date_terminated: string | null;
  path: string | null;
};

export const loadPersonnelPage = async (slug: string) =>
  withDb(async (client) => {
    const path = `/personnel/${slug}/`;
    const page = (
      await client.query(
        `select pp.personnel_id, pp.path, page.path as page_path, pp.page_title, pp.page_description,
                pp.headline_agency_personnel_id, pp.headline_agency_id,
                pp.headline_badge_number as badge_number,
                pp.headline_employment_status as employment_status,
                to_char(pp.headline_end_date, 'YYYY-MM-DD') as end_date,
                pp.headline_basis, pp.report_count, pp.civil_case_count,
                pp.open_civil_case_count
         from public.site_personnel_page pp
         join public.page_path page
           on page.page_type = 'personnel'
          and page.entity_kind = 'Personnel'
          and page.entity_id = pp.personnel_id
          and page.status = 'published'
         where pp.path = $1`,
        [path],
      )
    ).rows[0];
    if (!page) {
      throw new Error(
        `Personnel ${slug} has no published site_personnel_page row.`,
      );
    }
    const officer = (
      await client.query("select * from public.personnel where id = $1", [
        page.personnel_id,
      ])
    ).rows[0];
    if (!officer || officer.slug !== slug) {
      throw new Error(`Personnel ${slug} not found.`);
    }
    const agencyOfficers = (
      await client.query(
        `select ap.*, sa.employment_status
         from public.site_assignment sa
         join public.agency_personnel ap on ap.id = sa.agency_personnel_id
         where sa.personnel_path = $1`,
        [path],
      )
    ).rows;
    const agencyIds = agencyOfficers.map(
      (entry: { agency_id: string }) => entry.agency_id,
    );
    const agencies = agencyIds.length
      ? (
          await client.query(
            `select a.*, page.path as page_path
             from public.agency a
             left join public.page_path page
               on page.page_type = 'agency'
              and page.entity_kind = 'Agency'
              and page.entity_id = a.id
              and page.status = 'published'
             where a.id = any($1)`,
            [agencyIds],
          )
        ).rows
      : [];
    const reports: PersonnelReportRow[] = (
      await client.query(personnelReportsSql, [path])
    ).rows;
    const civilCases: PersonnelCivilCaseRow[] = (
      await client.query(personnelCivilCasesSql, [path])
    ).rows;
    // Each topic's published page_path path and its record_count.
    const topics = new Map<
      PersonnelTopicKind,
      { path: string; recordCount: number }
    >(
      (
        await client.query(
          `select t.topic, topic_path.path, t.record_count
           from public.site_topic_page t
           join public.page_path topic_path
             on topic_path.path = t.path
            and topic_path.page_type = 'topic'
            and topic_path.entity_kind = 'Personnel'
            and topic_path.status = 'published'
           where t.scope_path = $1 and t.scope_kind = 'personnel'`,
          [path],
        )
      ).rows.map(
        (row: {
          topic: PersonnelTopicKind;
          path: string;
          record_count: number | string;
        }) => [
          row.topic,
          { path: row.path, recordCount: Number(row.record_count) },
        ],
      ),
    );
    const assignmentAnnotations = agencyOfficers.length
      ? (
          await client.query(
            "select * from public.data_annotation where status = 'active' and subject_kind = 'AgencyPersonnel' and subject_id = any($1) order by id",
            [agencyOfficers.map((entry: { id: string }) => entry.id)],
          )
        ).rows
      : [];
    return {
      page,
      officer,
      agencyOfficers,
      agencies,
      reports,
      civilCases,
      topics,
      assignmentAnnotations,
    };
  });

export const loadPersonnelTopicPage = async (
  slug: string,
  topic: PersonnelTopicKind,
) =>
  withDb(async (client) => {
    const path = `/personnel/${slug}/`;
    const topicPage = (
      await client.query(
        `select topic.path, topic.record_count, person.path as person_path
         from public.site_topic_page topic
         join public.page_path person
           on person.page_type = 'personnel'
          and person.entity_kind = 'Personnel'
          and person.path = topic.scope_path
          and person.status = 'published'
         where topic.scope_path = $1
           and topic.scope_kind = 'personnel'
           and topic.topic = $2`,
        [path, topic],
      )
    ).rows[0];
    if (!topicPage) {
      throw new Error(
        `Personnel ${slug} has no published ${topic} row in site_topic_page.`,
      );
    }
    // The stored path is the source for links; it must be the built route.
    const routePath = `${path}${topic}/`;
    if (topicPage.path !== routePath) {
      throw new Error(
        `Personnel topic route ${routePath} does not match stored site_topic_page path ${topicPage.path}.`,
      );
    }
    const officer = (
      await client.query(
        `select p.id, p.first_name, p.last_name
         from public.site_personnel_page pp
         join public.personnel p on p.id = pp.personnel_id
         where pp.path = $1`,
        [path],
      )
    ).rows[0];
    if (!officer) {
      throw new Error(`Personnel ${slug} has no site_personnel_page row.`);
    }
    const reports: PersonnelReportRow[] =
      topic === "reports"
        ? (await client.query(personnelReportsSql, [path])).rows
        : [];
    const civilCases: PersonnelCivilCaseRow[] =
      topic === "civil-cases"
        ? (await client.query(personnelCivilCasesSql, [path])).rows
        : [];
    return {
      officer,
      // The person's published page_path path; the join above requires it.
      personPath: topicPage.person_path as string,
      // The topic's own stored path, used as the page's base path.
      topicPath: topicPage.path as string,
      recordCount: Number(topicPage.record_count),
      reports,
      civilCases,
    };
  });
