import { withDb } from "./db.js";

const assertValue = <T>(value: T | null | undefined, message: string): T => {
  if (value === null || value === undefined) {
    throw new Error(message);
  }
  return value;
};

// A report's people come from `site_report_personnel`. A person or agency is a
// link only when its own `page_path` row is published; otherwise its path is
// null and the page renders its name as text.
export type ReportOfficerEntry = {
  firstName: string | null;
  lastName: string | null;
  suffix: string | null;
  title: string | null;
  badge: string | null;
  personnelPath: string | null;
  agencyName: string;
  agencyPath: string | null;
};

type ReportOfficerRow = {
  agency_name: string;
  agency_path: string | null;
  badge_number: string | null;
  first_name: string | null;
  last_name: string | null;
  personnel_path: string | null;
  review_personnel_id: string;
  suffix: string | null;
  assignment_title: string | null;
};

type ReportDetailQuery = {
  report: Record<string, unknown> | null;
  reportOfficers: ReportOfficerRow[];
  reportLinks: ReportLinkSource[];
  publishedPages: { page_type: string; path: string }[];
};

// Parity fields collected by /report/new that the mockup displays
// post-approval, mapped from their storage columns and rendered only when
// present (see openspec/changes/align-report-pages/brainstorm.md). `charges`
// holds submitter-entered charges/allegations text (`reviews.charges`).
// Narrative answers use the current reviews columns and remain the
// submitter's own account.
export type ReportDetailFacts = {
  submitterRelationship: string | null;
  interactionType: string | null;
  setting: string | null;
  caseNumber: string | null;
  complaintFiled: string | null;
  bodycamRequested: string | null;
  incidentTime: string | null;
  feelings: string | null;
  charges: string | null;
  desiredOutcome: string | null;
  whatHappened: string | null;
  whatElse: string | null;
  purpose: string | null;
};

const nullableText = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value : null;

export const buildReportFacts = (
  report: Record<string, unknown>,
): ReportDetailFacts => ({
  submitterRelationship: nullableText(report.submitter_relationship),
  interactionType: nullableText(report.interaction_type),
  setting: nullableText(report.setting),
  caseNumber: nullableText(report.case_number),
  complaintFiled: nullableText(report.complaint_filed),
  bodycamRequested: nullableText(report.bodycam_requested),
  incidentTime: nullableText(report.incident_time),
  feelings: nullableText(report.how_felt),
  charges: nullableText(report.charges),
  desiredOutcome: nullableText(report.desired_outcome),
  whatHappened: nullableText(report.what_happened),
  whatElse: nullableText(report.what_else),
  purpose: nullableText(report.purpose),
});

// A crumb is a link only when its page_path row is published.
export type ReportBreadcrumb = { label: string; href: string | null };

export type ReportDetailModel = {
  report: Record<string, unknown>;
  facts: ReportDetailFacts;
  canonicalPath: string;
  breadcrumbs: ReportBreadcrumb[];
  officers: ReportOfficerEntry[];
  evidenceLinks: EvidenceLink[];
  relatedCases: { id: string; title: string; path: string | null }[];
};

const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

const buildOfficerEntries = (
  reportId: string,
  rows: ReportOfficerRow[],
): ReportOfficerEntry[] => {
  if (!rows.length) {
    throw new Error(`Report ${reportId} has no review_personnel records`);
  }
  return rows
    .map((row) => ({
      firstName: row.first_name,
      lastName: row.last_name,
      suffix: row.suffix,
      title: row.assignment_title,
      badge: row.badge_number || null,
      personnelPath: row.personnel_path,
      agencyName: row.agency_name,
      agencyPath: row.agency_path,
      reviewPersonnelId: row.review_personnel_id,
    }))
    .sort(
      (left, right) =>
        nameCollator.compare(left.lastName ?? "", right.lastName ?? "") ||
        nameCollator.compare(left.firstName ?? "", right.firstName ?? "") ||
        nameCollator.compare(left.reviewPersonnelId, right.reviewPersonnelId),
    )
    .map(({ reviewPersonnelId: _id, ...entry }) => entry);
};

type EvidenceLink = {
  id: string;
  title: string;
  url: string;
  source_name?: string | null;
  published_at?: string | null;
  notes?: string | null;
};
type ReportLinkSource = {
  id: string;
  title: string | null;
  url: string | null;
  civil_case_id: string | null;
  case_id: string | null;
  case_title: string | null;
  case_path: string | null;
};

const buildReportLinks = (links: ReportLinkSource[]) => {
  const evidenceLinks: EvidenceLink[] = [];
  const relatedCases: ReportDetailModel["relatedCases"] = [];
  for (const link of links) {
    const id = assertValue(
      nullableText(link.id),
      "Missing id for review_links row",
    );
    if (link.civil_case_id !== null) {
      const caseId = assertValue(
        nullableText(link.case_id),
        `Missing civil case ${link.civil_case_id} for review_links row ${id}`,
      );
      const title = assertValue(
        nullableText(link.case_title),
        `Missing title for civil case ${caseId} on review_links row ${id}`,
      );
      relatedCases.push({ id, title, path: link.case_path });
    } else {
      evidenceLinks.push({
        id,
        title: assertValue(
          link.title,
          `Missing title for review_links row ${id}`,
        ),
        url: assertValue(link.url, `Missing url for review_links row ${id}`),
      });
    }
  }
  return { evidenceLinks, relatedCases };
};

const buildBreadcrumbs = (
  report: Record<string, unknown>,
  reportId: string,
  publishedPages: ReportDetailQuery["publishedPages"],
): ReportBreadcrumb[] => {
  const required = (field: string) =>
    String(
      assertValue(report[field], `Report ${reportId} is missing ${field}.`),
    );
  const statePath = required("state_path");
  const areaPath = required("area_path");
  const placePath = required("place_path");
  const published = new Set(
    publishedPages.map((row) => `${row.page_type} ${row.path}`),
  );
  const crumb = (
    label: string,
    pageType: "location" | "report_archive" | "topic",
    path: string,
  ): ReportBreadcrumb => ({
    label,
    href: published.has(`${pageType} ${path}`) ? path : null,
  });
  const reportsPath = `${placePath}reports/`;
  const year = required("year");
  const month = required("month");
  const day = required("day");
  return [
    crumb(required("state_name"), "location", statePath),
    crumb(required("area_name"), "location", areaPath),
    crumb(required("place_name"), "location", placePath),
    crumb("Reports", "topic", reportsPath),
    crumb(year, "report_archive", `${reportsPath}${year}/`),
    crumb(month, "report_archive", `${reportsPath}${year}/${month}/`),
    crumb(day, "report_archive", `${reportsPath}${year}/${month}/${day}/`),
  ];
};

// The report is the one whose published `report` page_path row has this path.
export const loadReportDetail = async (
  path: string,
): Promise<ReportDetailModel | null> => {
  const data = await withDb(async (client): Promise<ReportDetailQuery> => {
    const report = (
      await client.query(
        `
          select
            r.*,
            report_path.path as page_path,
            v.place_path,
            v.place_name,
            v.area_path,
            v.area_name,
            v.state_path,
            v.state_name,
            v.year,
            v.month,
            v.day
          from public.site_report_page v
          join public.reviews r on r.id = v.review_id
          join public.page_path report_path
            on report_path.page_type = 'report'
           and report_path.entity_kind = 'Review'
           and report_path.entity_id = v.review_id
           and report_path.status = 'published'
          where report_path.path = $1
        `,
        [path],
      )
    ).rows[0];
    if (!report) {
      return {
        report: null,
        reportOfficers: [],
        reportLinks: [],
        publishedPages: [],
      };
    }
    const reportOfficers = (
      await client.query(
        `
          select
            v.review_personnel_id,
            v.first_name,
            v.last_name,
            v.suffix,
            v.assignment_title,
            v.agency_name,
            ap.badge_number,
            person_path.path as personnel_path,
            agency_path.path as agency_path
          from public.site_report_personnel v
          join public.review_personnel rp on rp.id = v.review_personnel_id
          join public.agency_personnel ap on ap.id = rp.agency_personnel_id
          left join public.page_path person_path
            on person_path.page_type = 'personnel'
           and person_path.entity_kind = 'Personnel'
           and person_path.entity_id = v.personnel_id
           and person_path.status = 'published'
          left join public.page_path agency_path
            on agency_path.page_type = 'agency'
           and agency_path.entity_kind = 'Agency'
           and agency_path.entity_id = v.agency_id
           and agency_path.status = 'published'
          where v.review_id = $1
        `,
        [report.id],
      )
    ).rows;
    const reportLinks = (
      await client.query(
        `
          select
            l.id,
            l.title,
            l.url,
            l.civil_case_id,
            c.id as case_id,
            c.title as case_title,
            case_path.path as case_path
          from public.review_links l
          left join public.civil_cases c on c.id = l.civil_case_id
          left join public.page_path case_path
            on case_path.page_type = 'civil_case'
           and case_path.entity_kind = 'CivilCase'
           and case_path.entity_id = c.id
           and case_path.status = 'published'
          where l.review_id = $1
          order by l.id
        `,
        [report.id],
      )
    ).rows;
    const reportsPath = `${report.place_path}reports/`;
    const publishedPages = (
      await client.query(
        `
          select path, page_type
          from public.page_path
          where status = 'published'
            and entity_kind = 'LocationPath'
            and page_type in ('location', 'topic', 'report_archive')
            and path = any($1)
        `,
        [
          [
            report.state_path,
            report.area_path,
            report.place_path,
            reportsPath,
            `${reportsPath}${report.year}/`,
            `${reportsPath}${report.year}/${report.month}/`,
            `${reportsPath}${report.year}/${report.month}/${report.day}/`,
          ],
        ],
      )
    ).rows;
    return { report, reportOfficers, reportLinks, publishedPages };
  });

  if (!data.report) {
    return null;
  }
  const reportId = assertValue(data.report.id, "Missing id for report row");
  const canonicalPath = assertValue(
    data.report.page_path,
    `Report ${reportId} is missing its page_path row.`,
  );
  const { evidenceLinks, relatedCases } = buildReportLinks(data.reportLinks);

  return {
    report: data.report,
    facts: buildReportFacts(data.report),
    canonicalPath: String(canonicalPath),
    breadcrumbs: buildBreadcrumbs(
      data.report,
      String(reportId),
      data.publishedPages,
    ),
    officers: buildOfficerEntries(String(reportId), data.reportOfficers),
    evidenceLinks,
    relatedCases,
  };
};
