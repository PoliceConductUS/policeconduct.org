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

export type LicenseTimelineEntry = {
  id: string;
  labels: RecordLabel[];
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

export type DisciplineRecord = {
  id: string;
  action: string;
  effectiveDate: string | null;
  expirationDate: string | null;
  caseNumber: string | null;
  documentUrl: string | null;
  allegation: string | null;
  violation: string | null;
  finding: string | null;
  chiefAction: string | null;
  sanction: string | null;
  authority: {
    name: string;
    abbreviation: string | null;
    href: string;
  };
  agencies: { id: string; name: string }[];
};

const trimOrNull = (value: unknown): string | null => {
  const text = String(value ?? "").trim();
  return text ? text : null;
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
            order by l.personnel_id, l.first_awarded desc nulls last, al.name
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
            select id, license_id, action, action_date, status, labels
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

const actionSortTime = (value: string | null): number =>
  value ? new Date(value).getTime() || 0 : Number.NEGATIVE_INFINITY;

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
          name: row.authority_name ?? "",
          abbreviation: trimOrNull(row.authority_abbreviation),
          website: trimOrNull(row.authority_website),
          href: row.authority_href,
        }
      : null,
  }));

  const licenseTypeById = new Map(
    licenseRows.map((row) => [row.id, row.license_type]),
  );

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
        action: row.action,
        actionDate: row.action_date ? String(row.action_date) : null,
        status: row.status,
        licenseId: row.license_id,
        licenseType: licenseTypeById.get(row.license_id) ?? "",
      });
    }
  }
  // Merge across the person's licenses -> newest first (undated last).
  timeline.sort(
    (a, b) => actionSortTime(b.actionDate) - actionSortTime(a.actionDate),
  );

  return { licenses, timeline };
};

// Only a tiny fraction of personnel have discipline records, so at build time
// (153k+ personnel pages) load the set of personnel who have any once and skip
// the per-page query for everyone else. Memoized per process, like other
// build-time loaders.
let disciplinedPersonnelPromise: Promise<Set<string>> | null = null;

const loadDisciplinedPersonnelSet = (): Promise<Set<string>> => {
  if (!disciplinedPersonnelPromise) {
    disciplinedPersonnelPromise = withDb(async (client) => {
      const rows = (
        await client.query(
          `select distinct personnel_id from public.discipline`,
        )
      ).rows;
      return new Set<string>(rows.map((row) => row.personnel_id));
    }).catch((error: unknown) => {
      disciplinedPersonnelPromise = null;
      throw error;
    });
  }
  return disciplinedPersonnelPromise;
};

export const loadDisciplineForPersonnel = async (
  personnelId: string,
): Promise<DisciplineRecord[]> => {
  const disciplined = await loadDisciplinedPersonnelSet();
  if (!disciplined.has(personnelId)) {
    return [];
  }
  return withDb(async (client): Promise<DisciplineRecord[]> => {
    const rows = (
      await client.query(
        `
          select
            d.id,
            d.action,
            d.effective_date::text as effective_date,
            d.expiration_date::text as expiration_date,
            d.case_number,
            d.document_url,
            d.allegation,
            d.violation,
            d.finding,
            d.chief_action,
            d.sanction,
            la.id as authority_id,
            la.name as authority_name,
            la.abbreviation as authority_abbreviation,
            lp.path as authority_path,
            lp.level as authority_level,
            authority_page.path as authority_href,
            coalesce((
              select jsonb_agg(distinct jsonb_build_object('id', a.id, 'name', a.name))
              from public.discipline_agency_personnel dap
              join public.agency_personnel ap on ap.id = dap.agency_personnel_id
              join public.agency a on a.id = ap.agency_id
              where dap.discipline_id = d.id
            ), '[]'::jsonb) as agencies
          from public.discipline d
          left join public.licensing_authority la
            on la.id = d.licensing_authority_id
          left join public.location_path lp
            on lp.location_path_id = la.location_path_id
          left join public.page_path authority_page
            on authority_page.entity_kind = 'LicensingAuthority'
           and authority_page.entity_id = la.id
           and authority_page.page_type = 'licensing_authority'
           and authority_page.status = 'published'
          where d.personnel_id = $1
          order by d.effective_date desc nulls last, d.id
        `,
        [personnelId],
      )
    ).rows;

    const agencyCollator = new Intl.Collator("en", { sensitivity: "base" });
    return rows.map((row) => {
      if (
        !row.authority_id ||
        !row.authority_name ||
        row.authority_level !== "state" ||
        !/^\/[^/]+\/$/.test(row.authority_path)
      ) {
        throw new Error(
          `Invalid licensing authority state path for discipline ${row.id}.`,
        );
      }
      const agencies: { id: string; name: string }[] = row.agencies;
      agencies.sort(
        (a, b) =>
          agencyCollator.compare(a.name, b.name) || a.id.localeCompare(b.id),
      );
      return {
        id: row.id,
        action: row.action,
        effectiveDate: row.effective_date,
        expirationDate: row.expiration_date,
        caseNumber: row.case_number,
        documentUrl: row.document_url,
        allegation: row.allegation,
        violation: row.violation,
        finding: row.finding,
        chiefAction: row.chief_action,
        sanction: row.sanction,
        authority: {
          name: row.authority_name,
          abbreviation: row.authority_abbreviation,
          href: row.authority_href,
        },
        agencies,
      };
    });
  });
};
