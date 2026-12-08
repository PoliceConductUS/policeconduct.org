import { groupBy } from "#src/lib/data.js";
import { withDb } from "#src/lib/db.js";
import type { CivicIndexModel } from "./civic-index.js";

export type CivicTopicKind =
  | "budget"
  | "civil-cases"
  | "fatal-force-incidents"
  | "liability-costs"
  | "outcomes-by-income";

export type CivicTopicAgencyRef = {
  href: string | null;
  id: string;
  name: string;
};

export type CivicTopicPersonnelRef = {
  href: string | null;
  id: string;
  name: string;
};

export type CivicCivilCaseRecord = {
  agencies: CivicTopicAgencyRef[];
  court?: string | null;
  dateTerminated?: string | null;
  filedDate: string;
  href: string | null;
  id: string;
  personnel: CivicTopicPersonnelRef[];
  searchText: string;
  title: string;
};

export type CivicTopicRecords =
  | {
      emptyLabel: string;
      kind: "civil-cases";
      rows: CivicCivilCaseRecord[];
      title: string;
      totalCount: number;
    }
  | {
      emptyLabel: string;
      kind:
        | "budget"
        | "fatal-force-incidents"
        | "liability-costs"
        | "outcomes-by-income";
      rows: [];
      title: string;
      totalCount: null;
    };

const requireText = (value: unknown, fieldName: string, rowId: string) => {
  const text = String(value ?? "").trim();
  if (!text) {
    throw new Error(`Topic record ${rowId} is missing required ${fieldName}.`);
  }
  return text;
};

const loadCivilCaseRecords = async (
  model: CivicIndexModel,
): Promise<CivicTopicRecords> => {
  const rows = await withDb(async (client) => {
    const cases = (
      await client.query(
        `
          select
            scope.civil_case_id as id,
            scope.title,
            scope.court,
            scope.filed_date::text as filed_date,
            scope.date_terminated::text as date_terminated,
            case_path.path as case_path
          from public.site_civil_case_scope scope
          left join public.page_path case_path
            on case_path.entity_kind = 'CivilCase'
           and case_path.entity_id = scope.civil_case_id
           and case_path.page_type = 'civil_case'
           and case_path.status = 'published'
          where scope.scope_path = $1
          order by scope.filed_date desc, scope.title asc, scope.cause_number asc
        `,
        [model.pagePath],
      )
    ).rows;
    const caseIds = cases.map((row: { id: string }) => row.id);

    if (!caseIds.length) {
      return { agencies: [], cases, officers: [] };
    }

    const agencies = (
      await client.query(
        `
          select distinct
            link.civil_case_id,
            link.agency_id as id,
            link.agency_name as name,
            agency_path.path as agency_path
          from public.site_civil_case_personnel link
          left join public.page_path agency_path
            on agency_path.entity_kind = 'Agency'
           and agency_path.entity_id = link.agency_id
           and agency_path.page_type = 'agency'
           and agency_path.status = 'published'
          where link.civil_case_id = any($1)
          order by link.agency_name, link.agency_id
        `,
        [caseIds],
      )
    ).rows;

    const officers = (
      await client.query(
        `
          select distinct
            link.civil_case_id,
            link.personnel_id as id,
            link.full_name as name,
            link.last_name,
            link.first_name,
            person_path.path as personnel_path
          from public.site_civil_case_personnel link
          left join public.page_path person_path
            on person_path.entity_kind = 'Personnel'
           and person_path.entity_id = link.personnel_id
           and person_path.page_type = 'personnel'
           and person_path.status = 'published'
          where link.civil_case_id = any($1)
          order by link.last_name, link.first_name, link.personnel_id
        `,
        [caseIds],
      )
    ).rows;

    return { agencies, cases, officers };
  });

  const agenciesByCase = groupBy(rows.agencies, "civil_case_id");
  const officersByCase = groupBy(rows.officers, "civil_case_id");
  const civilCases = rows.cases.map(
    (civilCase: {
      id: string;
      title: string;
      court: string | null;
      filed_date: string;
      date_terminated: string | null;
      case_path: string | null;
    }): CivicCivilCaseRecord => {
      const id = requireText(civilCase.id, "id", "unknown");
      const title = requireText(civilCase.title, "title", id);
      const agencies = (agenciesByCase[id] || []).map(
        (agency: {
          id: string;
          name: string;
          agency_path: string | null;
        }): CivicTopicAgencyRef => ({
          href: agency.agency_path,
          id: requireText(agency.id, "agency id", id),
          name: requireText(agency.name, "agency name", id),
        }),
      );
      const personnel = (officersByCase[id] || []).map(
        (officer: {
          id: string;
          name: string;
          personnel_path: string | null;
        }): CivicTopicPersonnelRef => ({
          href: officer.personnel_path,
          id: requireText(officer.id, "officer id", id),
          name: requireText(officer.name, "officer name", id),
        }),
      );
      return {
        agencies,
        court: civilCase.court || null,
        dateTerminated: civilCase.date_terminated || null,
        filedDate: requireText(civilCase.filed_date, "filed_date", id),
        href: civilCase.case_path,
        id,
        personnel,
        searchText: [
          title,
          civilCase.court,
          ...agencies.map((agency: CivicTopicAgencyRef) => agency.name),
          ...personnel.map((person: CivicTopicPersonnelRef) => person.name),
        ]
          .filter(Boolean)
          .join(" "),
        title,
      };
    },
  );

  return {
    emptyLabel: "No civil cases are connected to agencies in this scope.",
    kind: "civil-cases",
    rows: civilCases,
    title: "Civil Cases",
    totalCount: civilCases.length,
  };
};

export const loadCivicTopicRecords = async (
  model: CivicIndexModel,
  kind: CivicTopicKind,
): Promise<CivicTopicRecords> => {
  if (kind === "civil-cases") {
    return loadCivilCaseRecords(model);
  }

  return {
    emptyLabel:
      kind === "budget"
        ? "Budget records are not projected for this scope yet."
        : kind === "fatal-force-incidents"
          ? "Fatal force incident records are not projected for this scope yet."
          : kind === "liability-costs"
            ? "Liability cost records are not projected for this scope yet."
            : "Outcome records by income are not projected for this scope yet.",
    kind,
    rows: [],
    title:
      kind === "budget"
        ? "Budget"
        : kind === "fatal-force-incidents"
          ? "Fatal Force Incidents"
          : kind === "liability-costs"
            ? "Liability Costs"
            : "Outcomes by Income",
    totalCount: null,
  };
};
