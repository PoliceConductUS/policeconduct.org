import {
  requireAiComplaintSummary,
  requireComplaintSummaryUnavailability,
  type ComplaintSummaryUnavailability,
  type AiComplaintSummary,
} from "./ai-complaint-summary.js";
import { withDb } from "#src/lib/db.js";

export type CivilCaseCoverageLink = {
  id: string;
  title: string;
  url: string;
};

// A person or agency is a link only when its own page_path row is published;
// otherwise `path` is null and the page renders the name as text.
export type CivilCaseDetailOfficer = {
  id: string;
  title: string | null;
  first_name: string;
  last_name: string | null;
  path: string | null;
};

export type CivilCaseDetailAgency = {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  path: string | null;
};

export type CivilCaseDetail = {
  civilCase: {
    id: string;
    slug: string;
    page_path: string;
    location_path: string | null;
    location_name: string;
    title: string;
    cause_number: string;
    court: string | null;
    filed_date: string;
    date_terminated: string | null;
    claims_summary: string;
    ai_complaint_summary: AiComplaintSummary | null;
    complaint_summary_unavailability: ComplaintSummaryUnavailability | null;
    outcome: string | null;
    primary_source_url: string | null;
    created_at: string;
    updated_at: string;
  };
  officers: CivilCaseDetailOfficer[];
  agencies: CivilCaseDetailAgency[];
  /**
   * The location_path_id of every agency linked to the case through
   * civil_case_personnel -> agency_personnel -> agency, whether or not the
   * agency has a page. The search state filter values come from these.
   */
  agencyLocationPathIds: string[];
  coverageLinks: CivilCaseCoverageLink[];
};

const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

// The case is the one whose published `civil_case` page_path row has this path.
export const loadCivilCaseDetail = async (
  path: string,
): Promise<CivilCaseDetail | null> => {
  return withDb(async (client) => {
    const civilCase = (
      await client.query(
        `
          select
            v.civil_case_id as id,
            v.slug,
            case_path.path as page_path,
            v.title,
            v.cause_number,
            v.court,
            v.filed_date,
            v.date_terminated,
            v.outcome,
            v.claims_summary,
            v.primary_source_url,
            v.created_at,
            v.updated_at,
            v.incident_location_name as location_name,
            location_page.path as location_path,
            c.ai_complaint_summary,
            c.complaint_summary_unavailability
          from public.site_civil_case_page v
          join public.civil_cases c on c.id = v.civil_case_id
          join public.page_path case_path
            on case_path.page_type = 'civil_case'
           and case_path.entity_kind = 'CivilCase'
           and case_path.entity_id = v.civil_case_id
           and case_path.status = 'published'
          join public.location_path lp on lp.path = v.incident_location_path
          left join public.page_path location_page
            on location_page.page_type = 'location'
           and location_page.entity_kind = 'LocationPath'
           and location_page.entity_id = lp.location_path_id
           and location_page.status = 'published'
          where case_path.path = $1
        `,
        [path],
      )
    ).rows[0];
    if (!civilCase) {
      return null;
    }
    if (
      typeof civilCase.claims_summary !== "string" ||
      !civilCase.claims_summary.trim()
    ) {
      throw new Error(
        `Civil case ${civilCase.id || path} is missing required claims_summary.`,
      );
    }

    civilCase.ai_complaint_summary = requireAiComplaintSummary(
      civilCase.ai_complaint_summary,
    );

    civilCase.complaint_summary_unavailability =
      requireComplaintSummaryUnavailability(
        civilCase.complaint_summary_unavailability,
        civilCase.ai_complaint_summary,
      );

    const civilCaseLinks = (
      await client.query(
        `
          select id, title, url, created_at, updated_at
          from public.civil_case_links
          where civil_case_id = $1
          order by created_at, id
        `,
        [civilCase.id],
      )
    ).rows.map((link: { id: string; title: string; url: string }) => ({
      ...link,
    }));
    const officers: CivilCaseDetailOfficer[] = (
      await client.query(
        `
          select distinct
            v.personnel_id as id,
            v.first_name,
            v.last_name,
            v.assignment_title as title,
            person_path.path
          from public.site_civil_case_personnel v
          left join public.page_path person_path
            on person_path.page_type = 'personnel'
           and person_path.entity_kind = 'Personnel'
           and person_path.entity_id = v.personnel_id
           and person_path.status = 'published'
          where v.civil_case_id = $1
        `,
        [civilCase.id],
      )
    ).rows.sort(
      (left: CivilCaseDetailOfficer, right: CivilCaseDetailOfficer) =>
        nameCollator.compare(left.last_name ?? "", right.last_name ?? "") ||
        nameCollator.compare(left.first_name, right.first_name) ||
        nameCollator.compare(left.id, right.id),
    );

    const agencies: CivilCaseDetailAgency[] = (
      await client.query(
        `
          select distinct
            v.agency_id as id,
            v.agency_name as name,
            lp.display_name as city,
            agency.state,
            agency_path.path
          from public.site_civil_case_personnel v
          join public.agency agency on agency.id = v.agency_id
          join public.location_path lp
            on lp.location_path_id = agency.location_path_id
          left join public.page_path agency_path
            on agency_path.page_type = 'agency'
           and agency_path.entity_kind = 'Agency'
           and agency_path.entity_id = v.agency_id
           and agency_path.status = 'published'
          where v.civil_case_id = $1
        `,
        [civilCase.id],
      )
    ).rows.sort((left: CivilCaseDetailAgency, right: CivilCaseDetailAgency) =>
      nameCollator.compare(left.name, right.name),
    );

    const agencyLocationPathIds = (
      await client.query<{ location_path_id: string }>(
        `
          select distinct agency.location_path_id
          from public.civil_case_personnel link
          join public.agency_personnel assignment
            on assignment.id = link.agency_personnel_id
          join public.agency agency on agency.id = assignment.agency_id
          where link.civil_case_id = $1
          order by agency.location_path_id
        `,
        [civilCase.id],
      )
    ).rows.map((row) => row.location_path_id);

    return {
      civilCase,
      officers,
      agencies,
      agencyLocationPathIds,
      coverageLinks: civilCaseLinks,
    };
  });
};
