import { withDb } from "#src/lib/db.js";

export type LicensingAuthority = {
  id: string;
  name: string;
  abbreviation: string | null;
  website: string | null;
  href: string | null;
};

export type License = {
  id: string;
  licenseType: string;
  status: string | null;
  firstAwarded: string | null;
  authority: LicensingAuthority | null;
};

// A label a source set on a license action or assignment. href links to the
// labeled explanation on its licensing authority page; null when that page is
// not published.
export type RecordLabel = {
  text: string;
  tone: "warning";
  href: string | null;
};

// The case number, document and decision details a source publishes for a
// license action (Minnesota POST disciplinary actions); null on an action
// without them.
export type LicenseActionDetails = {
  caseNumber: string | null;
  documentUrl: string | null;
  endDate: string | null;
  allegation: string | null;
  violation: string | null;
  finding: string | null;
  chiefAction: string | null;
  sanction: string | null;
};

export type LicenseTimelineEntry = {
  id: string;
  labels: RecordLabel[];
  details: LicenseActionDetails | null;
  action: string;
  actionDate: string | null;
  status: string | null;
  licenseId: string;
  licenseType: string;
};

export type PersonnelLicensing = {
  licenses: License[];
  timeline: LicenseTimelineEntry[];
};

type RawLicense = {
  id: string;
  personnel_id: string;
  license_type: string;
  status: string | null;
  first_awarded: unknown;
  authority_id: string | null;
  authority_name: string | null;
  authority_abbreviation: string | null;
  authority_website: string | null;
  authority_path: string;
  authority_level: string;
  authority_href: string | null;
};

type RawAction = {
  id: string;
  license_id: string;
  action: string;
  action_date: unknown;
  status: string | null;
  labels: unknown;
  case_number: string | null;
  document_url: string | null;
  end_date: string | null;
  allegation: string | null;
  violation: string | null;
  finding: string | null;
  chief_action: string | null;
  sanction: string | null;
};

// Every personnel page needs licensing, so at build time (153k+ pages) load all
// licenses + actions once and serve each page from memory instead of running a
// pair of queries per page. Memoized per process, like other build-time loaders.
let allLicensingPromise: Promise<{
  licensesByPersonnel: Map<string, RawLicense[]>;
  actionsByLicense: Map<string, RawAction[]>;
}> | null = null;

const loadAllLicensing = () => {
  if (!allLicensingPromise) {
    allLicensingPromise = withDb(async (client) => {
      const licenseRows: RawLicense[] = (
        await client.query(
          `
            select
              l.id, l.personnel_id, al.name as license_type, l.status,
              l.first_awarded,
              la.id as authority_id, la.name as authority_name,
              la.abbreviation as authority_abbreviation,
              la.website as authority_website,
              lp.path as authority_path, lp.level as authority_level,
              authority_page.path as authority_href
            from public.license l
            join public.authority_license al on al.id = l.authority_license_id
            left join public.licensing_authority la
              on la.id = al.licensing_authority_id
            left join public.location_path lp on lp.location_path_id = la.location_path_id
            left join public.page_path authority_page
              on authority_page.entity_kind = 'LicensingAuthority'
             and authority_page.entity_id = la.id
             and authority_page.page_type = 'licensing_authority'
             and authority_page.status = 'published'
            order by l.personnel_id, l.first_awarded desc nulls last, al.name, l.id
          `,
        )
      ).rows;
      const licensesByPersonnel = new Map<string, RawLicense[]>();
      for (const row of licenseRows) {
        if (
          row.authority_id &&
          (row.authority_level !== "state" ||
            !/^\/[^/]+\/$/.test(row.authority_path))
        ) {
          throw new Error(
            `Invalid licensing authority state path for ${row.authority_id}.`,
          );
        }
        const list = licensesByPersonnel.get(row.personnel_id);
        if (list) list.push(row);
        else licensesByPersonnel.set(row.personnel_id, [row]);
      }

      const actionRows: RawAction[] = (
        await client.query(
          `
            select id, license_id, action, action_date, status, labels,
              case_number, document_url, end_date::text as end_date,
              allegation, violation, finding, chief_action, sanction
            from public.license_action
            order by action_date desc nulls last, id
          `,
        )
      ).rows;
      const actionsByLicense = new Map<string, RawAction[]>();
      for (const row of actionRows) {
        const list = actionsByLicense.get(row.license_id);
        if (list) list.push(row);
        else actionsByLicense.set(row.license_id, [row]);
      }

      return { licensesByPersonnel, actionsByLicense };
    }).catch((error: unknown) => {
      allLicensingPromise = null;
      throw error;
    });
  }
  return allLicensingPromise;
};

// Explanation id -> link to it on its licensing authority page. Loaded once
// per process; the table holds a handful of rows.
let explanationHrefsPromise: Promise<Map<string, string | null>> | null = null;

export const loadExplanationHrefs = () => {
  if (!explanationHrefsPromise) {
    explanationHrefsPromise = withDb(async (client) => {
      const rows: { id: string; page_path: string | null }[] = (
        await client.query(
          `
            select e.id, page.path as page_path
            from public.licensing_authority_explanation e
            left join public.page_path page
              on page.entity_kind = 'LicensingAuthority'
             and page.entity_id = e.licensing_authority_id
             and page.page_type = 'licensing_authority'
             and page.status = 'published'
          `,
        )
      ).rows;
      return new Map(
        rows.map((row) => [
          row.id,
          row.page_path
            ? `${row.page_path}#${explanationAnchor(row.id)}`
            : null,
        ]),
      );
    }).catch((error: unknown) => {
      explanationHrefsPromise = null;
      throw error;
    });
  }
  return explanationHrefsPromise;
};

// The id attribute of an explanation on its licensing authority page.
export const explanationAnchor = (id: string): string =>
  `explanation-${id.replace(/[^A-Za-z0-9_-]+/g, "-")}`;

// Stored labels -> RecordLabel. Fails on a malformed label or a label linked
// to an explanation that does not exist.
export const resolveLabels = (
  value: unknown,
  explanationHrefs: Map<string, string | null>,
  subject: string,
): RecordLabel[] => {
  if (!Array.isArray(value)) {
    throw new Error(`${subject} labels must be an array.`);
  }
  return value.map(
    (label: { text?: unknown; tone?: unknown; explanation_id?: unknown }) => {
      if (typeof label?.text !== "string" || label.tone !== "warning") {
        throw new Error(`${subject} has a malformed label.`);
      }
      if (label.explanation_id === undefined) {
        return { text: label.text, tone: "warning", href: null };
      }
      const explanationId = String(label.explanation_id);
      if (!explanationHrefs.has(explanationId)) {
        throw new Error(
          `${subject} has a label linked to explanation ${explanationId}, which public.licensing_authority_explanation does not hold.`,
        );
      }
      return {
        text: label.text,
        tone: "warning",
        href: explanationHrefs.get(explanationId) ?? null,
      };
    },
  );
};

const licenseActionDetails = (row: RawAction): LicenseActionDetails | null => {
  const details: LicenseActionDetails = {
    caseNumber: row.case_number,
    documentUrl: row.document_url,
    endDate: row.end_date,
    allegation: row.allegation,
    violation: row.violation,
    finding: row.finding,
    chiefAction: row.chief_action,
    sanction: row.sanction,
  };
  return Object.values(details).some((value) => value !== null)
    ? details
    : null;
};

// An entry with no date sorts after every dated entry. A date that does not
// parse fails the build.
const actionSortTime = (entry: LicenseTimelineEntry): number => {
  if (entry.actionDate === null) return Number.NEGATIVE_INFINITY;
  const time = new Date(entry.actionDate).getTime();
  if (Number.isNaN(time)) {
    throw new Error(
      `LicenseAction ${entry.id} has an action_date that does not parse: ${entry.actionDate}`,
    );
  }
  return time;
};

// Newest first, undated last; entries with the same date are ordered by
// license_action.id.
export const sortLicenseTimeline = (
  entries: LicenseTimelineEntry[],
): LicenseTimelineEntry[] => {
  const times = new Map(entries.map((entry) => [entry, actionSortTime(entry)]));
  return [...entries].sort((a, b) => {
    const timeA = times.get(a)!;
    const timeB = times.get(b)!;
    if (timeA !== timeB) return timeA < timeB ? 1 : -1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
};

export const loadLicensingForPersonnel = async (
  personnelId: string,
): Promise<PersonnelLicensing> => {
  const { licensesByPersonnel, actionsByLicense } = await loadAllLicensing();
  const explanationHrefs = await loadExplanationHrefs();
  const licenseRows = licensesByPersonnel.get(personnelId) || [];

  const licenses: License[] = licenseRows.map((row) => ({
    id: row.id,
    licenseType: row.license_type,
    status: row.status,
    firstAwarded: row.first_awarded ? String(row.first_awarded) : null,
    authority: row.authority_id
      ? {
          id: row.authority_id,
          name: row.authority_name!,
          abbreviation: row.authority_abbreviation,
          website: row.authority_website,
          href: row.authority_href,
        }
      : null,
  }));

  const timeline: LicenseTimelineEntry[] = [];
  for (const license of licenseRows) {
    for (const row of actionsByLicense.get(license.id) || []) {
      timeline.push({
        id: row.id,
        labels: resolveLabels(
          row.labels,
          explanationHrefs,
          `LicenseAction ${row.id}`,
        ),
        details: licenseActionDetails(row),
        action: row.action,
        actionDate: row.action_date ? String(row.action_date) : null,
        status: row.status,
        licenseId: row.license_id,
        licenseType: license.license_type,
      });
    }
  }
  return { licenses, timeline: sortLicenseTimeline(timeline) };
};
