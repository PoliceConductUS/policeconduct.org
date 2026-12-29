import { buildBeatMap, type BeatMap } from "./arrest-beats.js";
import { incomeTable, type IncomeRow } from "./arrest-income.js";
import { withDb } from "#src/lib/db.js";

/** One arrest scope of `site_arrest_coverage` with its `site_arrest_breakdown` rows. */
export type ArrestProfileRecord = {
  /** The agency page path, or null when that page is not published. */
  agency: { name: string; href: string | null };
  coverage: {
    source: string;
    firstMonth: string;
    lastMonth: string;
    totalArrests: number;
    chargeRows: number;
    distinctChargeRecords: number;
    arrestsWithoutBeat: number;
    arrestsWithoutIncomeBand: number;
  };
  breakdowns: Record<string, unknown> &
    Record<
      "by_year" | "by_month" | "by_iso_week" | "by_day_of_week",
      Record<string, number>
    >;
  beatMap?: BeatMap;
};
/**
 * `id` and `assignmentId` are both the scope's `agency_personnel_id`.
 * `incomeRows` holds the scope's `income_band` rows in `lower_limit` order.
 */
export type ArrestProfile = ArrestProfileRecord & {
  id: string;
  assignmentId: string;
  incomeRows: IncomeRow[];
};
export type AgencyArrestProfile = ArrestProfileRecord & { agencyId: string };

type CountColumn =
  "arrest_count" | "charge_row_count" | "distinct_charge_record_count";
// The record's `breakdowns` keys, by the view's dimension and count column.
const dimensionKeys: Record<string, [string, CountColumn][]> = {
  year: [["by_year", "arrest_count"]],
  month: [["by_month", "arrest_count"]],
  iso_week: [["by_iso_week", "arrest_count"]],
  day_of_week: [["by_day_of_week", "arrest_count"]],
  hour: [["by_hour", "arrest_count"]],
  charge_level: [
    ["arrests_by_level", "arrest_count"],
    ["charge_rows_by_level", "charge_row_count"],
    ["distinct_charge_records_by_level", "distinct_charge_record_count"],
  ],
  charge_literal: [
    ["arrests_by_offense", "arrest_count"],
    ["charge_rows_by_offense", "charge_row_count"],
    ["distinct_charge_records_by_offense", "distinct_charge_record_count"],
  ],
};

/** An `arrest_beat` row left-joined to `police_beat` on `police_beat.id = bucket`. */
export type BeatRow = {
  bucket: string;
  arrest_count: number;
  code: string | null;
  name: string | null;
  geometry: unknown;
};

const beatCollator = new Intl.Collator("en", { numeric: true });

/** The map of one scope's beat rows in beat-code order; no rows give no map. */
export const beatMapFromRows = (beatRows: BeatRow[]): BeatMap | undefined => {
  if (beatRows.length === 0) return undefined;
  const beats = beatRows.map(
    ({ bucket, arrest_count, code, name, geometry }) => {
      if (code === null && name === null && geometry === null)
        throw new Error(
          `Missing police beat for arrest breakdown row ${bucket}`,
        );
      return { code, name, geometry, count: arrest_count };
    },
  );
  return buildBeatMap(
    beats.sort((left, right) =>
      beatCollator.compare(String(left.code), String(right.code)),
    ),
  );
};

type Client = Parameters<Parameters<typeof withDb>[0]>[0];
// A scope's key columns; `agency_personnel_id` is null on an agency's own row.
type ScopeRow = {
  agency_id: string;
  agency_personnel_id: string | null;
  personnel_id: string | null;
  source_namespace: string | null;
};
type Scope = { row: ScopeRow; record: ArrestProfileRecord };

// Reads the agency scopes (`agency_personnel_id` null) or the personnel scopes,
// each with its count rows and beat rows.
const loadScopes = async (client: Client, kind: "agency" | "personnel") => {
  const scope = `agency_personnel_id is ${kind === "personnel" ? "not null" : "null"}`;
  const key = (row: Pick<ScopeRow, "agency_id" | "agency_personnel_id">) =>
    kind === "personnel" ? row.agency_personnel_id! : row.agency_id;
  const { rows } =
    await client.query(`select coverage.agency_id, coverage.agency_personnel_id,
      coverage.first_month, coverage.last_month, coverage.arrest_count,
      coverage.charge_row_count, coverage.distinct_charge_record_count,
      coverage.arrest_without_beat_count,
      coverage.arrest_without_income_band_count, coverage.source_namespace,
      assignment.personnel_id, agency.name as agency_name,
      agency_page.path as agency_path
      from public.site_arrest_coverage coverage
      join public.agency agency on agency.id = coverage.agency_id
      left join public.agency_personnel assignment
        on assignment.id = coverage.agency_personnel_id
      left join public.page_path agency_page
        on agency_page.page_type = 'agency'
       and agency_page.entity_kind = 'Agency'
       and agency_page.entity_id = agency.id
       and agency_page.status = 'published'
      where coverage.${scope}
      order by assignment.personnel_id, coverage.first_month,
        coverage.agency_personnel_id, coverage.agency_id`);
  const { rows: counts } = await client.query(
    `select agency_id, agency_personnel_id, dimension, bucket, arrest_count,
      charge_row_count, distinct_charge_record_count
      from public.site_arrest_breakdown
      where ${scope} and dimension = any($1)`,
    [Object.keys(dimensionKeys)],
  );
  const { rows: beats } =
    await client.query(`select breakdown.agency_id, breakdown.agency_personnel_id,
      breakdown.bucket, breakdown.arrest_count, beat.code, beat.name, beat.geometry
      from public.site_arrest_breakdown breakdown
      left join public.police_beat beat on beat.id = breakdown.bucket
      where breakdown.${scope} and breakdown.dimension = 'arrest_beat'`);
  const breakdowns = new Map<string, Record<string, Record<string, number>>>();
  for (const row of counts) {
    const scopeBreakdowns = breakdowns.get(key(row)) ?? {};
    for (const [name, column] of dimensionKeys[row.dimension])
      (scopeBreakdowns[name] ??= {})[row.bucket] = row[column];
    breakdowns.set(key(row), scopeBreakdowns);
  }
  const beatRows = new Map<string, BeatRow[]>();
  for (const row of beats)
    beatRows.set(key(row), [...(beatRows.get(key(row)) ?? []), row]);
  return rows.map((row): Scope => ({
    row,
    record: {
      agency: { name: row.agency_name, href: row.agency_path },
      coverage: {
        source: row.source_namespace,
        firstMonth: row.first_month,
        lastMonth: row.last_month,
        totalArrests: row.arrest_count,
        chargeRows: row.charge_row_count,
        distinctChargeRecords: row.distinct_charge_record_count,
        arrestsWithoutBeat: row.arrest_without_beat_count,
        arrestsWithoutIncomeBand: row.arrest_without_income_band_count,
      },
      // A scope with arrests has rows in the four required dimensions; the
      // arrest section fails when one is absent.
      breakdowns: (breakdowns.get(key(row)) ??
        {}) as ArrestProfileRecord["breakdowns"],
      beatMap: beatMapFromRows(beatRows.get(key(row)) ?? []),
    },
  }));
};

// Every personnel scope's `income_band` rows, left-joined to their band and in
// `lower_limit` order. A row with no band keeps its place with a null label.
const loadIncomeRows = async (client: Client) => {
  const { rows } =
    await client.query(`select breakdown.agency_personnel_id, breakdown.bucket,
      breakdown.arrest_count, band.label
      from public.site_arrest_breakdown breakdown
      left join public.household_income_band band on band.id = breakdown.bucket
      where breakdown.agency_personnel_id is not null
        and breakdown.dimension = 'income_band'
      order by band.lower_limit`);
  const incomeRows = new Map<string, unknown[]>();
  for (const { agency_personnel_id: id, bucket, arrest_count, label } of rows)
    incomeRows.set(id, [
      ...(incomeRows.get(id) ?? []),
      { bucket, arrestCount: arrest_count, label },
    ]);
  return incomeRows;
};

let profilesByPersonnel: Promise<Map<string, ArrestProfile[]>> | undefined;

export const loadArrestProfilesForPersonnel = async (
  personnelId: string,
): Promise<ArrestProfile[]> => {
  profilesByPersonnel ??= withDb(async (client) => {
    const map = new Map<string, ArrestProfile[]>();
    const incomeRows = await loadIncomeRows(client);
    for (const { row, record } of await loadScopes(client, "personnel")) {
      const profiles = map.get(row.personnel_id!) ?? [];
      const id = row.agency_personnel_id!;
      profiles.push({
        id,
        assignmentId: id,
        ...record,
        incomeRows: incomeTable(id, incomeRows.get(id) ?? []),
      });
      map.set(row.personnel_id!, profiles);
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
    const map = new Map<string, AgencyArrestProfile[]>();
    for (const { row, record } of await loadScopes(client, "agency")) {
      // The agency page always shows the map's "Source:" text.
      if (typeof row.source_namespace !== "string" || !row.source_namespace)
        throw new Error(`Missing arrest source for agency ${row.agency_id}`);
      map.set(row.agency_id, [{ agencyId: row.agency_id, ...record }]);
    }
    return map;
  }).catch((error: unknown) => {
    profilesByAgency = undefined;
    throw error;
  });
  return (await profilesByAgency).get(agencyId) ?? [];
};
