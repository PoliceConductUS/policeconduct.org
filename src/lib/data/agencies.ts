import { withDb } from "#src/lib/db.js";
import type { AgencyFinderResult } from "./types.js";
type AgencyFinderRow = {
  id: string;
  name: string;
  state: string;
  administrative_area: string;
  city: string | null;
  postal_code: string | null;
  path: string;
};
const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

const compareNullable = (left?: string | null, right?: string | null) =>
  nameCollator.compare(left || "", right || "");

const requireText = (value: unknown, fieldName: string, agencyId: string) => {
  const text = String(value ?? "").trim();
  if (!text) {
    throw new Error(`Agency ${agencyId} is missing required ${fieldName}`);
  }
  return text;
};

export const loadAgencyFinderResults = async (): Promise<
  AgencyFinderResult[]
> => {
  const agencies = await withDb(async (client): Promise<AgencyFinderRow[]> => {
    return (
      await client.query(
        `select
           agency_id as id,
           name,
           state,
           area_name as administrative_area,
           city,
           zip_code as postal_code,
           path
         from public.site_agency_page`,
      )
    ).rows;
  });

  const results: AgencyFinderResult[] = agencies.map((agency) => {
    const id = requireText(agency.id, "id", "unknown");

    return {
      id,
      name: requireText(agency.name, "name", id),
      state: requireText(agency.state, "state", id),
      administrativeArea: requireText(
        agency.administrative_area,
        "location administrative_area",
        id,
      ),
      administrativeAreaSlug: null,
      city: agency.city || null,
      zipCode: agency.postal_code || null,
      canonicalPath: requireText(agency.path, "canonicalPath", id),
    };
  });

  results.sort((a, b) => {
    const nameCompare = nameCollator.compare(a.name, b.name);
    if (nameCompare !== 0) {
      return nameCompare;
    }
    return compareNullable(a.id, b.id);
  });

  return results;
};
