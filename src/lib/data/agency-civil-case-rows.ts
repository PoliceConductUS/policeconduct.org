import type { loadAgencyDetail } from "#src/lib/data/agency-detail.js";

export type CivilCaseRow = {
  id: string;
  slug: string;
  title?: string | null;
  cause_number?: string | null;
  filed_date?: string | null;
  date_terminated?: string | null;
  court?: string | null;
  outcome?: string | null;
  caseUrl: string | null;
  personnel: CivilCasePersonnelRef[];
  personnelNames: string[];
};

export type CivilCasePersonnelRef = {
  href: string | null;
  id: string;
  name: string;
};

// One row per (case, person, case agency) link, read from intake's views
// site_agency_staff_other_civil_case and site_civil_case_personnel. The
// fields are nullable because the loader left-joins them; the builder throws
// when a required one is missing. Each *_path is the related row's published
// page_path path, or null when it has no published page.
export type StaffOtherJobCaseLink = {
  civil_case_id: string;
  slug: string | null;
  title: string | null;
  cause_number: string | null;
  filed_date: string | null;
  date_terminated: string | null;
  court: string | null;
  outcome: string | null;
  case_path: string | null;
  personnel_id: string | null;
  first_name: string | null;
  last_name: string | null;
  personnel_path: string | null;
  case_agency_id: string | null;
  case_agency_name: string | null;
  case_agency_path: string | null;
};

export type StaffOtherJobCaseAgency = {
  id: string;
  name: string;
  href: string | null;
};

export type StaffOtherJobPerson = {
  id: string;
  name: string;
  href: string | null;
  caseAgencies: StaffOtherJobCaseAgency[];
};

export type StaffOtherJobCaseRow = {
  id: string;
  slug: string;
  title: string;
  cause_number: string | null;
  filed_date: string;
  date_terminated: string | null;
  court: string | null;
  outcome: string | null;
  caseUrl: string | null;
  staff: StaffOtherJobPerson[];
};

type CivilCaseOfficer = {
  first_name?: string | null;
  id?: string | null;
  last_name?: string | null;
  path?: string | null;
};

const compareText = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
}).compare;

const getTime = (value?: string | null) =>
  value ? new Date(value).getTime() : 0;

const getOfficerName = (officer: CivilCaseOfficer) =>
  [officer.first_name, officer.last_name].filter(Boolean).join(" ");

const requireCaseText = (
  value: string | null | undefined,
  field: string,
  caseId: string,
) => {
  if (!value) {
    throw new Error(`Civil case ${caseId} is missing required ${field}.`);
  }
  return value;
};

const getPersonnelRef = (
  officer: CivilCaseOfficer,
  caseId: string,
): CivilCasePersonnelRef => {
  const id = requireCaseText(officer.id, "linked personnel id", caseId);
  return {
    href: officer.path || null,
    id,
    name: requireCaseText(
      getOfficerName(officer),
      `linked personnel name (personnel ${id})`,
      caseId,
    ),
  };
};

const uniquePersonnel = (personnel: CivilCasePersonnelRef[]) => {
  const byId = new Map<string, CivilCasePersonnelRef>();
  for (const person of personnel) {
    byId.set(person.id, person);
  }
  return [...byId.values()];
};

const compareCases = (
  left: { filed_date?: string | null; title?: string | null },
  right: { filed_date?: string | null; title?: string | null },
) => {
  const dateCompare = getTime(right.filed_date) - getTime(left.filed_date);
  if (dateCompare !== 0) return dateCompare;
  return compareText(left.title || "", right.title || "");
};

export const buildAgencyCivilCaseRows = (
  data: Pick<Awaited<ReturnType<typeof loadAgencyDetail>>, "civilCases">,
) => {
  const casesById = new Map<string, CivilCaseRow>();

  for (const caseItem of data.civilCases) {
    const personnel = uniquePersonnel(
      (caseItem.officers || []).map((officer: CivilCaseOfficer) =>
        getPersonnelRef(officer, caseItem.id),
      ),
    );
    casesById.set(caseItem.id, {
      id: caseItem.id,
      slug: caseItem.slug,
      title: caseItem.title,
      cause_number: caseItem.cause_number,
      filed_date: caseItem.filed_date,
      date_terminated: caseItem.date_terminated,
      court: caseItem.court,
      outcome: caseItem.outcome,
      caseUrl: caseItem.caseUrl,
      personnel,
      personnelNames: personnel.map((person) => person.name),
    });
  }

  return [...casesById.values()].sort(compareCases);
};

type StaffEntry = {
  person: StaffOtherJobPerson;
  firstName: string;
  lastName: string;
  agenciesById: Map<string, StaffOtherJobCaseAgency>;
};

// Groups the other-jobs links into one row per case, one entry per person in
// a row, and one entry per case agency for that person.
export const buildStaffOtherJobCaseRows = (
  links: StaffOtherJobCaseLink[],
): StaffOtherJobCaseRow[] => {
  const casesById = new Map<
    string,
    { row: StaffOtherJobCaseRow; staffById: Map<string, StaffEntry> }
  >();

  for (const link of links) {
    const caseId = requireCaseText(link.civil_case_id, "id", "unknown");
    let entry = casesById.get(caseId);
    if (!entry) {
      entry = {
        row: {
          id: caseId,
          slug: requireCaseText(link.slug, "slug", caseId),
          title: requireCaseText(link.title, "title", caseId),
          cause_number: link.cause_number,
          filed_date: requireCaseText(link.filed_date, "filed_date", caseId),
          date_terminated: link.date_terminated,
          court: link.court,
          outcome: link.outcome,
          caseUrl: link.case_path,
          staff: [],
        },
        staffById: new Map(),
      };
      casesById.set(caseId, entry);
    }

    const personnelId = requireCaseText(
      link.personnel_id,
      "linked personnel",
      caseId,
    );
    let staff = entry.staffById.get(personnelId);
    if (!staff) {
      staff = {
        person: {
          id: personnelId,
          name: requireCaseText(
            getOfficerName(link),
            `linked personnel name (personnel ${personnelId})`,
            caseId,
          ),
          href: link.personnel_path,
          caseAgencies: [],
        },
        firstName: link.first_name || "",
        lastName: link.last_name || "",
        agenciesById: new Map(),
      };
      entry.staffById.set(personnelId, staff);
    }

    const caseAgencyId = requireCaseText(
      link.case_agency_id,
      `case agency id (personnel ${personnelId})`,
      caseId,
    );
    if (!staff.agenciesById.has(caseAgencyId)) {
      staff.agenciesById.set(caseAgencyId, {
        id: caseAgencyId,
        name: requireCaseText(
          link.case_agency_name,
          `case agency name (agency ${caseAgencyId})`,
          caseId,
        ),
        href: link.case_agency_path,
      });
    }
  }

  return [...casesById.values()]
    .map(({ row, staffById }) => ({
      ...row,
      staff: [...staffById.values()]
        .sort(
          (left, right) =>
            compareText(left.lastName, right.lastName) ||
            compareText(left.firstName, right.firstName) ||
            compareText(left.person.id, right.person.id),
        )
        .map(({ person, agenciesById }) => ({
          ...person,
          caseAgencies: [...agenciesById.values()].sort(
            (left, right) =>
              compareText(left.name, right.name) ||
              compareText(left.id, right.id),
          ),
        })),
    }))
    .sort(compareCases);
};

// Page N of the agency civil-cases page shows page N of each list, so the
// last page follows the longer list.
export const lastAgencyCivilCasesPage = (
  rowCounts: number[],
  pageSize: number,
) => Math.max(1, ...rowCounts.map((count) => Math.ceil(count / pageSize)));
