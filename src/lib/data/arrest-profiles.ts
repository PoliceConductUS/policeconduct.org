import { buildBeatMap, type BeatMap } from "./arrest-beats.js";
import { withDb } from "#src/lib/db.js";

export type ArrestProfileRecord = {
  id: string;
  /** The agency page path, or null when that page is not published. */
  agency: { name: string; href: string | null };
  coverage: {
    agency: string;
    source: string;
    firstMonth: string;
    lastMonth: string;
    totalArrests: number;
    chargeRows: number;
    distinctChargeRecords: number;
  };
  breakdowns: Record<string, unknown> &
    Record<
      "by_year" | "by_month" | "by_iso_week" | "by_day_of_week",
      Record<string, number>
    >;
  beatMap?: BeatMap;
  updatedAt: string;
};
export type ArrestProfile = ArrestProfileRecord & { assignmentId: string };
export type AgencyArrestProfile = ArrestProfileRecord & { agencyId: string };

let profilesByPersonnel: Promise<Map<string, ArrestProfile[]>> | undefined;

export const loadArrestProfilesForPersonnel = async (
  personnelId: string,
): Promise<ArrestProfile[]> => {
  profilesByPersonnel ??= withDb(async (client) => {
    const { rows } =
      await client.query(`select profile.*, assignment.personnel_id,
      agency.id as agency_id, agency.name as agency_name, agency_page.path as agency_path,
      profile.updated_at::text as updated_at
      from public.arrest_profile profile
      join public.agency_personnel assignment on assignment.id = profile.agency_personnel_id
      join public.agency agency on agency.id = assignment.agency_id
      left join public.page_path agency_page
        on agency_page.page_type = 'agency'
       and agency_page.entity_kind = 'Agency'
       and agency_page.entity_id = agency.id
       and agency_page.status = 'published'
      order by assignment.personnel_id, profile.coverage->>'firstMonth', profile.id`);
    const map = new Map<string, ArrestProfile[]>();
    for (const row of rows) {
      const profiles = map.get(row.personnel_id) ?? [];
      profiles.push({
        id: row.id,
        assignmentId: row.agency_personnel_id,
        agency: {
          name: row.agency_name,
          href: row.agency_path,
        },
        coverage: row.coverage,
        breakdowns: row.breakdowns,
        updatedAt: row.updated_at,
      });
      map.set(row.personnel_id, profiles);
    }
    return map;
  }).catch((error: unknown) => {
    profilesByPersonnel = undefined;
    throw error;
  });
  return (await profilesByPersonnel).get(personnelId) ?? [];
};

let profilesByAgency: Promise<Map<string, AgencyArrestProfile[]>> | undefined;

export const loadArrestProfilesForAgency = async (
  agencyId: string,
): Promise<AgencyArrestProfile[]> => {
  profilesByAgency ??= withDb(async (client) => {
    const { rows } =
      await client.query(`select profile.*, agency.name as agency_name,
      agency_page.path as agency_path, profile.updated_at::text as updated_at
      from public.agency_arrest_profile profile
      join public.agency agency on agency.id = profile.agency_id
      left join public.page_path agency_page
        on agency_page.page_type = 'agency'
       and agency_page.entity_kind = 'Agency'
       and agency_page.entity_id = agency.id
       and agency_page.status = 'published'
      order by profile.agency_id, profile.coverage->>'firstMonth', profile.id`);
    const map = new Map<string, AgencyArrestProfile[]>();
    for (const row of rows) {
      const profiles = map.get(row.agency_id) ?? [];
      profiles.push({
        id: row.id,
        agencyId: row.agency_id,
        beatMap: Object.hasOwn(row.breakdowns, "by_arrest_beat")
          ? buildBeatMap(
              row.breakdowns.arrest_beat_boundaries,
              row.breakdowns.by_arrest_beat,
              row.coverage.totalArrests,
            )
          : undefined,
        agency: {
          name: row.agency_name,
          href: row.agency_path,
        },
        coverage: row.coverage,
        breakdowns: row.breakdowns,
        updatedAt: row.updated_at,
      });
      map.set(row.agency_id, profiles);
    }
    return map;
  }).catch((error: unknown) => {
    profilesByAgency = undefined;
    throw error;
  });
  return (await profilesByAgency).get(agencyId) ?? [];
};
