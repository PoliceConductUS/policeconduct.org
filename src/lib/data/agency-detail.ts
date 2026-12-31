import { groupBy } from "#src/lib/data.js";
import { withDb } from "#src/lib/db.js";
import { loadCoverageLinksForAgency } from "./coverage.js";
import {
  buildStaffOtherJobCaseRows,
  type StaffOtherJobCaseLink,
} from "./agency-civil-case-rows.js";

export type AgencyScopedTopicKind = "personnel" | "reports" | "civil-cases";

export const requireAgencyText = (
  value: unknown,
  fieldName: string,
  agencyId: string,
) => {
  const text = String(value ?? "").trim();
  if (!text) {
    throw new Error(`Agency ${agencyId} is missing required ${fieldName}`);
  }
  return text;
};

// Route params come from the published agency page row: site_agency_page holds
// one row per agency whose page_path row (page_type 'agency') is published.
const agencyLocationStaticPathSelect = `
  select
    ap.agency_id as id,
    ap.path as canonical_path
  from public.site_agency_page ap
`;

// A topic route (personnel/, reports/, civil-cases/) is built exactly when its
// own page_path row (page_type 'topic') is published.
const agencyTopicPageJoinSql = `
  join public.page_path topic
    on topic.page_type = 'topic'
   and topic.entity_kind = 'Agency'
   and topic.entity_id = ap.agency_id
   and topic.status = 'published'
   and topic.path = ap.path || $1 || '/'
`;

const toAgencyLocationStaticPath = (agency: {
  id: string | null;
  canonical_path: string | null;
}) => {
  const agencyId = requireAgencyText(agency.id, "id", "unknown");
  const pathParts = requireAgencyText(agency.canonical_path, "path", agencyId)
    .split("/")
    .filter(Boolean);
  if (pathParts.length !== 4) {
    throw new Error(
      `Agency ${agencyId} has malformed canonical path ${agency.canonical_path}.`,
    );
  }
  return {
    params: {
      category: pathParts[0],
      administrativeArea: pathParts[1],
      place: pathParts[2],
      agencySlug: pathParts[3],
    },
  };
};

// The license an assignment links through agency_personnel.license_id, as
// stored, or null when it links none. The person's other licenses are never
// used.
export const rosterLicense = (assignment: {
  id: string;
  license_id: string | null;
  license_row_id: string | null;
  license_type: string | null;
  license_status: string | null;
}): { licenseType: string; status: string | null } | null => {
  if (assignment.license_id === null) return null;
  if (assignment.license_row_id === null) {
    throw new Error(
      `agency_personnel ${assignment.id} has license_id ${assignment.license_id}, which public.license does not hold.`,
    );
  }
  return {
    licenseType: assignment.license_type!,
    status: assignment.license_status,
  };
};

export const loadAgencyLocationStaticPaths = async () => {
  const agencies = await withDb(async (client) => {
    return (
      await client.query(
        `
          ${agencyLocationStaticPathSelect}
          order by canonical_path
        `,
      )
    ).rows;
  });

  return agencies.map(toAgencyLocationStaticPath);
};

export const loadAgencyLocationStaticPathsForTopic = async (
  kind: AgencyScopedTopicKind,
) => {
  const agencies = await withDb(async (client) => {
    return (
      await client.query(
        `
          ${agencyLocationStaticPathSelect}
          ${agencyTopicPageJoinSql}
          order by canonical_path
        `,
        [kind],
      )
    ).rows;
  });

  return agencies.map(toAgencyLocationStaticPath);
};

// One row per agency whose civil-cases topic page is published, with the
// length of each list that loadAgencyDetail loads for its civil-cases pages:
// its own cases (site_civil_case_scope at scope_level 'agency') and the cases
// from staff members' other jobs (site_agency_staff_other_civil_case). One
// query counts both for every agency.
export const loadAgencyCivilCaseListLengths = async () => {
  const agencies = await withDb(async (client) => {
    return (
      await client.query<{
        id: string | null;
        canonical_path: string | null;
        own_count: number;
        other_count: number;
      }>(
        `
          select
            ap.agency_id as id,
            ap.path as canonical_path,
            (
              select count(distinct scope.civil_case_id)::int
              from public.site_civil_case_scope scope
              join public.site_civil_case_page case_page
                on case_page.civil_case_id = scope.civil_case_id
              where scope.scope_path = ap.path
                and scope.scope_level = 'agency'
            ) as own_count,
            (
              select count(distinct other.civil_case_id)::int
              from public.site_agency_staff_other_civil_case other
              where other.agency_id = ap.agency_id
            ) as other_count
          from public.site_agency_page ap
          ${agencyTopicPageJoinSql}
          order by canonical_path
        `,
        ["civil-cases"],
      )
    ).rows;
  });

  return agencies.map((agency) => ({
    ...toAgencyLocationStaticPath(agency),
    ownCount: agency.own_count,
    otherCount: agency.other_count,
  }));
};

type AgencyRouteParams = {
  agencySlug?: string | null;
  administrativeArea?: string | null;
  category?: string | null;
  place?: string | null;
};

const agencyRoutePathFor = (params: AgencyRouteParams) => {
  const category = requireAgencyText(
    params.category,
    "route category",
    "route",
  );
  const administrativeArea = requireAgencyText(
    params.administrativeArea,
    "route administrativeArea",
    "route",
  );
  const place = requireAgencyText(params.place, "route place", "route");
  const agencySlug = requireAgencyText(
    params.agencySlug,
    "route agencySlug",
    "route",
  );

  return {
    agencySlug,
    agencyPath: `/${category}/${administrativeArea}/${place}/${agencySlug}/`,
    locationPath: `/${category}/${administrativeArea}/${place}/`,
  };
};

export const loadAgencyDetailByRouteParams = async (
  params: AgencyRouteParams,
) => {
  const route = agencyRoutePathFor(params);
  const agencyId = await withDb(async (client) => {
    return (
      await client.query(
        `select agency_id from public.site_agency_page where path = $1`,
        [route.agencyPath],
      )
    ).rows[0]?.agency_id as string | undefined;
  });

  if (!agencyId) {
    throw new Error(`Agency route ${route.agencyPath} did not resolve.`);
  }

  return loadAgencyDetail(agencyId);
};

// A related row is a link when its own page_path row is published, so each
// related path comes from a join on entity_kind, entity_id and its page_type.
const loadAgencyRows = async (agencyId: string) =>
  withDb(async (client) => {
    const agency = (
      await client.query(
        `
          select
            ap.agency_id as id,
            ap.slug,
            ap.name,
            ap.status,
            ap.status_date::text as status_date,
            ap.address,
            ap.place_name as city,
            ap.state,
            ap.zip_code,
            ap.contact_name,
            ap.contact_email,
            ap.latitude,
            ap.longitude,
            ap.created_at,
            ap.updated_at,
            ap.path as canonical_path,
            ap.place_path as required_place_path,
            place_page.path as location_path,
            ap.area_name as administrative_area,
            ap.area_path as required_area_path,
            area_page.path as administrative_area_path,
            ap.state_name as state_display_name,
            ap.state_path as required_state_path,
            state_page.path as state_path,
            ap.personnel_count,
            ap.current_personnel_count,
            ap.former_personnel_count,
            ap.unknown_personnel_count,
            agency.location_path_id
          from public.site_agency_page ap
          join public.agency agency on agency.id = ap.agency_id
          left join public.page_path place_page
            on place_page.path = ap.place_path
           and place_page.page_type = 'location'
           and place_page.status = 'published'
          left join public.page_path area_page
            on area_page.path = ap.area_path
           and area_page.page_type = 'location'
           and area_page.status = 'published'
          left join public.page_path state_page
            on state_page.path = ap.state_path
           and state_page.page_type = 'location'
           and state_page.status = 'published'
          where ap.agency_id = $1
        `,
        [agencyId],
      )
    ).rows[0];
    if (!agency) {
      throw new Error(
        `Agency ${agencyId} has no published row in site_agency_page.`,
      );
    }
    const agencyPhones = (
      await client.query(
        `select phone_number, description
         from public.site_agency_phone
         where agency_id = $1
         order by agency_phone_number_id`,
        [agencyId],
      )
    ).rows;
    const federalAgency = (
      await client.query(
        `select ap.federal_agency_id as id, ap.federal_agency_name as name,
                page.path
         from public.site_agency_page ap
         left join public.page_path page
           on page.page_type = 'federal_agency'
          and page.entity_kind = 'FederalAgency'
          and page.entity_id = ap.federal_agency_id
          and page.status = 'published'
         where ap.agency_id = $1
           and ap.federal_agency_id is not null`,
        [agencyId],
      )
    ).rows[0];
    const assignments = (
      await client.query(
        `select
           sa.agency_personnel_id as id,
           sa.personnel_id,
           sa.first_name,
           sa.last_name,
           sa.title,
           sa.badge_number,
           sa.start_date::text as start_date,
           sa.end_date::text as end_date,
           sa.person_report_count,
           sa.person_adverse_action_count,
           ap.license_id,
           l.id as license_row_id,
           al.name as license_type,
           l.status as license_status,
           page.path as personnel_path
         from public.site_assignment sa
         left join public.agency_personnel ap
           on ap.id = sa.agency_personnel_id
         left join public.license l on l.id = ap.license_id
         left join public.authority_license al
           on al.id = l.authority_license_id
         left join public.page_path page
           on page.page_type = 'personnel'
          and page.entity_kind = 'Personnel'
          and page.entity_id = sa.personnel_id
          and page.status = 'published'
         where sa.agency_id = $1
         order by sa.agency_personnel_id`,
        [agencyId],
      )
    ).rows;
    const reports = (
      await client.query(
        `select
           r.review_id as id,
           r.title,
           r.incident_date::text as incident_date,
           page.path
         from public.site_report_page r
         left join public.page_path page
           on page.page_type = 'report'
          and page.entity_kind = 'Review'
          and page.entity_id = r.review_id
          and page.status = 'published'
         where r.review_id in (
           select rp.review_id
           from public.review_personnel rp
           join public.agency_personnel ap on ap.id = rp.agency_personnel_id
           where ap.agency_id = $1
         )
         order by r.incident_date desc, r.review_id`,
        [agencyId],
      )
    ).rows;
    const civilCases = (
      await client.query(
        `select
           scope.civil_case_id as id,
           case_page.slug,
           scope.title,
           scope.cause_number,
           scope.court,
           scope.filed_date::text as filed_date,
           scope.date_terminated::text as date_terminated,
           case_page.outcome,
           page.path as case_path
         from public.site_civil_case_scope scope
         join public.site_civil_case_page case_page
           on case_page.civil_case_id = scope.civil_case_id
         left join public.page_path page
           on page.page_type = 'civil_case'
          and page.entity_kind = 'CivilCase'
          and page.entity_id = scope.civil_case_id
          and page.status = 'published'
         where scope.scope_path = $1
           and scope.scope_level = 'agency'
         order by scope.filed_date desc, scope.title asc,
                  scope.cause_number asc`,
        [agency.canonical_path],
      )
    ).rows;
    const civilCaseIds = civilCases.map((row: { id: string }) => row.id);
    const civilCaseOfficers = civilCaseIds.length
      ? (
          await client.query(
            `select distinct
               ccp.civil_case_id,
               sa.personnel_id as id,
               sa.first_name,
               sa.last_name,
               sa.title,
               page.path as personnel_path
             from public.civil_case_personnel ccp
             join public.site_assignment sa
               on sa.agency_personnel_id = ccp.agency_personnel_id
             left join public.page_path page
               on page.page_type = 'personnel'
              and page.entity_kind = 'Personnel'
              and page.entity_id = sa.personnel_id
              and page.status = 'published'
             where ccp.civil_case_id = any($1)`,
            [civilCaseIds],
          )
        ).rows
      : [];
    // Cases tied to a staff member's job at another agency come from intake's
    // view site_agency_staff_other_civil_case. Each case's links to people
    // who work or worked at this agency, and the agency the case is tied to
    // for them, come from site_civil_case_personnel. The joins are left joins
    // so a case with a missing link reaches buildStaffOtherJobCaseRows, which
    // throws.
    const staffOtherJobCaseLinks = (
      await client.query<StaffOtherJobCaseLink>(
        `select
           other.civil_case_id,
           case_page.slug,
           case_page.title,
           case_page.cause_number,
           case_page.court,
           case_page.filed_date::text as filed_date,
           case_page.date_terminated::text as date_terminated,
           case_page.outcome,
           case_path.path as case_path,
           link.personnel_id,
           link.first_name,
           link.last_name,
           personnel_path.path as personnel_path,
           link.agency_id as case_agency_id,
           link.agency_name as case_agency_name,
           agency_path.path as case_agency_path
         from public.site_agency_staff_other_civil_case other
         left join public.site_civil_case_page case_page
           on case_page.civil_case_id = other.civil_case_id
         left join public.page_path case_path
           on case_path.page_type = 'civil_case'
          and case_path.entity_kind = 'CivilCase'
          and case_path.entity_id = other.civil_case_id
          and case_path.status = 'published'
         left join public.site_civil_case_personnel link
           on link.civil_case_id = other.civil_case_id
          and link.personnel_id in (
            select staff.personnel_id
            from public.site_assignment staff
            where staff.agency_id = other.agency_id
          )
         left join public.page_path personnel_path
           on personnel_path.page_type = 'personnel'
          and personnel_path.entity_kind = 'Personnel'
          and personnel_path.entity_id = link.personnel_id
          and personnel_path.status = 'published'
         left join public.page_path agency_path
           on agency_path.page_type = 'agency'
          and agency_path.entity_kind = 'Agency'
          and agency_path.entity_id = link.agency_id
          and agency_path.status = 'published'
         where other.agency_id = $1`,
        [agencyId],
      )
    ).rows;
    // The agency's published topic pages (personnel/, reports/, civil-cases/).
    const topicPages = (
      await client.query<{ path: string }>(
        `select topic.path
         from public.page_path topic
         where topic.page_type = 'topic'
           and topic.entity_kind = 'Agency'
           and topic.entity_id = $1
           and topic.status = 'published'`,
        [agencyId],
      )
    ).rows;
    return {
      agency,
      agencyPhones,
      topicPages,
      assignments,
      federalAgency,
      reports,
      civilCases,
      civilCaseOfficers,
      staffOtherJobCaseLinks,
    };
  });

const buildAgencyDetail = async (agencyId: string) => {
  const data = await loadAgencyRows(agencyId);
  const coverageLinks = await loadCoverageLinksForAgency(agencyId);

  const agencyRequiredId = requireAgencyText(data.agency.id, "id", "unknown");
  const agencyName = requireAgencyText(
    data.agency.name,
    "name",
    agencyRequiredId,
  );
  const agencyState = requireAgencyText(
    data.agency.state,
    "state",
    agencyRequiredId,
  );
  const agencySlug = requireAgencyText(
    data.agency.slug,
    "slug",
    agencyRequiredId,
  );
  const categoryLabel = requireAgencyText(
    data.agency.state_display_name,
    "state display_name",
    agencyRequiredId,
  );
  // Every agency has a state, area and place path; a missing one fails. The
  // link is the published location page_path path, or undefined (text).
  requireAgencyText(
    data.agency.required_state_path,
    "state path",
    agencyRequiredId,
  );
  requireAgencyText(
    data.agency.required_area_path,
    "administrative_area path",
    agencyRequiredId,
  );
  requireAgencyText(
    data.agency.required_place_path,
    "place path",
    agencyRequiredId,
  );
  // The page_path path of a published location page, or undefined.
  const categoryPath: string | undefined = data.agency.state_path ?? undefined;
  const administrativeArea = requireAgencyText(
    data.agency.administrative_area,
    "administrative_area",
    agencyRequiredId,
  );
  // The page_path path of a published location page, or undefined.
  const administrativeAreaPath: string | undefined =
    data.agency.administrative_area_path ?? undefined;
  const placeLabel = requireAgencyText(
    data.agency.city,
    "city",
    agencyRequiredId,
  );
  // The page_path path of a published location page, or undefined.
  const placePath: string | undefined = data.agency.location_path ?? undefined;
  const canonicalAgencyPath = requireAgencyText(
    data.agency.canonical_path,
    "path",
    agencyRequiredId,
  );
  const agencyPath = canonicalAgencyPath;
  // Each topic link is the topic's published page_path path, keyed by the
  // segment after the agency path.
  const topicPaths = new Map(
    data.topicPages.map(({ path }: { path: string }) => [
      path.slice(agencyPath.length, -1),
      path,
    ]),
  );

  const civilCaseOfficersByCase = groupBy(
    data.civilCaseOfficers,
    "civil_case_id",
  );
  const compareText = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "base",
  }).compare;
  const timeFor = (
    value?: string | null,
    fallback = Number.POSITIVE_INFINITY,
  ) => (value ? new Date(value).getTime() : fallback);
  type PersonnelSortKey = {
    entry: {
      personnel_id?: string | null;
      start_date?: string | null;
      end_date?: string | null;
      title?: string | null;
    };
    officer?: { first_name?: string | null; last_name?: string | null };
  };
  const comparePersonnelEntry = (
    left: PersonnelSortKey,
    right: PersonnelSortKey,
  ) => {
    const lastNameCompare = compareText(
      left.officer?.last_name || "",
      right.officer?.last_name || "",
    );
    if (lastNameCompare !== 0) return lastNameCompare;

    const firstNameCompare = compareText(
      left.officer?.first_name || "",
      right.officer?.first_name || "",
    );
    if (firstNameCompare !== 0) return firstNameCompare;

    const startDateCompare =
      timeFor(left.entry.start_date) - timeFor(right.entry.start_date);
    if (startDateCompare !== 0) return startDateCompare;

    const endDateCompare =
      timeFor(left.entry.end_date) - timeFor(right.entry.end_date);
    if (endDateCompare !== 0) return endDateCompare;

    return compareText(
      left.entry.personnel_id || "",
      right.entry.personnel_id || "",
    );
  };

  const assignmentRows = data.assignments
    .map(
      (assignment: {
        id: string;
        personnel_id: string;
        first_name: string | null;
        last_name: string | null;
        title: string | null;
        badge_number: string | null;
        start_date: string | null;
        end_date: string | null;
        person_report_count: number;
        person_adverse_action_count: number;
        license_id: string | null;
        license_row_id: string | null;
        license_type: string | null;
        license_status: string | null;
        personnel_path: string | null;
      }) => ({
        entry: {
          id: assignment.id,
          personnel_id: assignment.personnel_id,
          badge_number: assignment.badge_number,
          start_date: assignment.start_date,
          end_date: assignment.end_date,
          title: assignment.title,
          license: rosterLicense(assignment),
        },
        officer: {
          id: assignment.personnel_id,
          first_name: assignment.first_name,
          last_name: assignment.last_name,
          path: assignment.personnel_path,
        },
        reportCount: assignment.person_report_count,
        adverseActionCount: assignment.person_adverse_action_count,
      }),
    )
    .sort(comparePersonnelEntry);

  // One roster entry per person; the person's assignment rows at this agency
  // are nested in `assignments`, and `entry` is the first of them.
  const employeesByPerson = new Map<
    string,
    (typeof assignmentRows)[number][]
  >();
  for (const row of assignmentRows) {
    const rows = employeesByPerson.get(row.entry.personnel_id) ?? [];
    rows.push(row);
    employeesByPerson.set(row.entry.personnel_id, rows);
  }
  const employees = [...employeesByPerson.values()].map((rows) => ({
    ...rows[0],
    assignments: rows.map((row) => row.entry),
  }));

  const civilCases = data.civilCases.map(
    (record: {
      id: string;
      slug: string;
      title: string;
      cause_number: string | null;
      filed_date: string;
      date_terminated: string | null;
      court: string | null;
      outcome: string | null;
      case_path: string | null;
    }) => ({
      ...record,
      officers: (civilCaseOfficersByCase[record.id] || []).map(
        (officer: {
          id: string;
          first_name: string | null;
          last_name: string | null;
          title: string | null;
          personnel_path: string | null;
        }) => ({
          id: officer.id,
          first_name: officer.first_name,
          last_name: officer.last_name,
          title: officer.title || null,
          path: officer.personnel_path,
        }),
      ),
      caseUrl: record.case_path,
    }),
  );

  // Cases tied to staff members' jobs at other agencies: a separate list with
  // its own count, never added to civilCases.
  const staffOtherJobCivilCases = buildStaffOtherJobCaseRows(
    data.staffOtherJobCaseLinks,
  );

  const reportedReports = data.reports.map(
    (report: {
      id: string;
      title: string;
      incident_date: string;
      path: string | null;
    }) => ({
      id: report.id,
      title: report.title,
      incidentDate: report.incident_date,
      url: report.path,
    }),
  );

  return {
    ...data,
    employees,
    civilCases,
    staffOtherJobCivilCases,
    reportedReports,
    coverageLinks,
    agencyName,
    agencyState,
    agencySlug,
    categoryLabel,
    categoryPath,
    agencyPath,
    canonicalAgencyPath,
    administrativeArea,
    administrativeAreaPath,
    placeLabel,
    placePath,
    locationPathId: requireAgencyText(
      data.agency.location_path_id,
      "location_path_id",
      agencyRequiredId,
    ),
    topicPaths: {
      personnel: topicPaths.get("personnel"),
      reports: topicPaths.get("reports"),
      civilCases: topicPaths.get("civil-cases"),
    },
    counts: {
      civilCases: civilCases.length,
      staffOtherJobCivilCases: staffOtherJobCivilCases.length,
      reports: reportedReports.length,
      personnel: data.agency.personnel_count as number,
      currentPersonnel: data.agency.current_personnel_count as number,
      formerPersonnel: data.agency.former_personnel_count as number,
      uncertainPersonnel: data.agency.unknown_personnel_count as number,
      coverage: coverageLinks.length,
    },
  };
};

const agencyDetailCache = new Map<
  string,
  ReturnType<typeof buildAgencyDetail>
>();

export const loadAgencyDetail = async (agencyId: string) => {
  if (process.env.NODE_ENV !== "production") {
    return buildAgencyDetail(agencyId);
  }

  let cached = agencyDetailCache.get(agencyId);
  if (!cached) {
    cached = buildAgencyDetail(agencyId).catch((error: unknown) => {
      agencyDetailCache.delete(agencyId);
      throw error;
    });
    agencyDetailCache.set(agencyId, cached);
  }
  return cached;
};
