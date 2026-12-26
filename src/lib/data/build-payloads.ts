import { withDb } from "#src/lib/db.js";
import {
  administrativeAreaKindFor,
  administrativeAreaPluralFor,
  administrativeAreaPluralForState,
  type AdministrativeAreaKind,
} from "./administrative-area-kind.js";

export type LocationChildPayload = {
  childCount: number;
  coverage: LocationCoveragePayload;
  kind?: string | null;
  label: string;
  mapPoint?: LocationMapPoint | null;
  path: string;
};

export type LocationMapBounds = {
  maxLat: number;
  maxLng: number;
  minLat: number;
  minLng: number;
};

export type LocationMapPoint = {
  lat: number;
  lng: number;
};

export type LocationAgencyPayload = {
  address?: string | null;
  administrativeArea?: string | null;
  city?: string | null;
  civilCases: number;
  id: string;
  mapPoint?: LocationMapPoint | null;
  name: string;
  path: string;
  personnel: number;
  reports: number;
  slug: string;
};

export type LocationCoveragePayload = {
  agencies: number;
  civilCases: number;
  personnel: number;
  reports: number;
};

export type LocationTopic = "civil-cases" | "reports";

export type LocationPagePayload = {
  administrativeArea?: string | null;
  administrativeAreaKind?: string | null;
  administrativeAreaPlural?: string | null;
  administrativeAreaSlug?: string | null;
  agencies?: LocationAgencyPayload[];
  children?: LocationChildPayload[];
  coverage: LocationCoveragePayload;
  displayName: string;
  level: "state" | "administrative_area" | "place";
  /** The published location_list page_path path, or null. */
  listPath: string | null;
  /** The location row's own location_path_id. */
  locationPathId: string;
  mapBounds?: LocationMapBounds | null;
  parentPath?: string | null;
  /** The parent location's path when its page is published, else null. */
  parentPagePath: string | null;
  path: string;
  state: string;
  stateLabel: string;
  /** The state's path when its page is published, else null. */
  statePagePath: string | null;
  /** Each published topic page's page_path path, by topic. */
  topicPaths: Partial<Record<LocationTopic, string>>;
};

export type StateMapRow = {
  agencyCount: number;
  displayName: string;
  path: string;
  stateCode: string;
};

export type ReportArchiveRow = {
  /** The location_path_id of the archive's own scope location. */
  locationPathId: string;
  path: string;
  reportPaths: string[];
  scopeLevel: "administrative_area" | "place" | "state";
};

export type ReportSummaryPayload = {
  address?: string | null;
  canonicalPath: string;
  day: string;
  id: string;
  incidentDate: string;
  latitude?: number | null;
  administrativeAreaName: string;
  administrativeAreaSlug: string;
  locationPath: string;
  /** The location_path_id of the report's place. */
  locationPathId: string;
  longitude?: number | null;
  month: string;
  slug: string;
  state: string;
  stateName: string;
  placeName: string;
  placeSlug: string;
  title: string;
  year: string;
};

let locationPayloadCache: Promise<LocationPagePayload[]> | null = null;
let reportArchiveCache: Promise<ReportArchiveRow[]> | null = null;
let reportSummaryPayloadCache: Promise<ReportSummaryPayload[]> | null = null;

type LocationRow = {
  agency_count: number;
  area_name: string | null;
  area_segment: string | null;
  child_count: number;
  civil_case_count: number;
  current_personnel_count: number;
  display_name: string;
  level: LocationPagePayload["level"];
  list_path: string | null;
  location_path_id: string;
  map_latitude: number | null;
  map_longitude: number | null;
  map_max_latitude: number | null;
  map_max_longitude: number | null;
  map_min_latitude: number | null;
  map_min_longitude: number | null;
  parent_path: string | null;
  path: string;
  report_count: number;
  state_name: string;
  state_segment: string;
};

type AgencyRow = {
  address: string | null;
  area_name: string;
  civil_case_count: number;
  city: string | null;
  current_personnel_count: number;
  agency_id: string;
  latitude: number | null;
  longitude: number | null;
  name: string;
  path: string;
  place_path: string;
  report_count: number;
  slug: string;
};

type TopicRow = { path: string; scope_path: string; topic: LocationTopic };

const mapPointFor = (row: {
  map_latitude: number | null;
  map_longitude: number | null;
}): LocationMapPoint | null =>
  row.map_latitude === null || row.map_longitude === null
    ? null
    : { lat: row.map_latitude, lng: row.map_longitude };

const mapBoundsFor = (row: LocationRow): LocationMapBounds | null =>
  row.map_min_latitude === null ||
  row.map_min_longitude === null ||
  row.map_max_latitude === null ||
  row.map_max_longitude === null
    ? null
    : {
        maxLat: row.map_max_latitude,
        maxLng: row.map_max_longitude,
        minLat: row.map_min_latitude,
        minLng: row.map_min_longitude,
      };

const coverageFor = (row: LocationRow): LocationCoveragePayload => ({
  agencies: row.agency_count,
  civilCases: row.civil_case_count,
  personnel: row.current_personnel_count,
  reports: row.report_count,
});

const requireValue = <T>(value: T | null, field: string, path: string) => {
  if (value === null || value === undefined || value === "") {
    throw new Error(`Location ${path} is missing required ${field}.`);
  }
  return value;
};

export const buildLocationPayloads = (
  rows: LocationRow[],
  agencyRows: AgencyRow[],
  topicRows: TopicRow[],
): LocationPagePayload[] => {
  const topicsByScope = new Map<
    string,
    Partial<Record<LocationTopic, string>>
  >();
  for (const topic of topicRows) {
    topicsByScope.set(topic.scope_path, {
      ...topicsByScope.get(topic.scope_path),
      [topic.topic]: topic.path,
    });
  }
  // Every row is a published location page, so a breadcrumb link to a parent
  // or state is a path in this set.
  const publishedLocationPaths = new Set(rows.map((row) => row.path));
  const publishedOrNull = (path: string | null) =>
    path !== null && publishedLocationPaths.has(path) ? path : null;
  const agenciesByPlace = new Map<string, LocationAgencyPayload[]>();
  for (const agency of agencyRows) {
    agenciesByPlace.set(agency.place_path, [
      ...(agenciesByPlace.get(agency.place_path) ?? []),
      {
        address: agency.address,
        administrativeArea: agency.area_name,
        city: agency.city,
        civilCases: agency.civil_case_count,
        id: agency.agency_id,
        mapPoint:
          agency.latitude === null || agency.longitude === null
            ? null
            : { lat: agency.latitude, lng: agency.longitude },
        name: agency.name,
        path: agency.path,
        personnel: agency.current_personnel_count,
        reports: agency.report_count,
        slug: agency.slug,
      },
    ]);
  }
  const kindByAreaPath = new Map<string, AdministrativeAreaKind>(
    rows
      .filter((row) => row.level === "administrative_area")
      .map((row) => [row.path, administrativeAreaKindFor(row.display_name)]),
  );
  const childrenByParent = new Map<string, LocationChildPayload[]>();
  for (const row of rows) {
    if (row.level === "state") continue;
    const parentPath = requireValue(row.parent_path, "parent_path", row.path);
    childrenByParent.set(parentPath, [
      ...(childrenByParent.get(parentPath) ?? []),
      {
        childCount: row.child_count,
        coverage: coverageFor(row),
        kind: kindByAreaPath.get(row.path) ?? null,
        label: row.display_name,
        mapPoint: mapPointFor(row),
        path: row.path,
      },
    ]);
  }

  return rows.map((row): LocationPagePayload => {
    const base = {
      coverage: coverageFor(row),
      displayName: row.display_name,
      level: row.level,
      listPath: row.list_path,
      locationPathId: row.location_path_id,
      mapBounds: mapBoundsFor(row),
      parentPath: row.parent_path,
      parentPagePath: publishedOrNull(row.parent_path),
      path: row.path,
      state: row.state_segment,
      stateLabel: row.state_name,
      statePagePath: publishedOrNull(`/${row.state_segment}/`),
      topicPaths: topicsByScope.get(row.path) ?? {},
    };
    if (row.level === "state") {
      const children = childrenByParent.get(row.path) ?? [];
      return {
        ...base,
        administrativeAreaPlural: administrativeAreaPluralForState(
          children.map((child) => ({
            administrativeAreaKind: kindByAreaPath.get(child.path)!,
          })),
        ),
        children,
      };
    }
    const administrativeArea = requireValue(
      row.level === "administrative_area" ? row.display_name : row.area_name,
      "area name",
      row.path,
    );
    const areaFields = {
      administrativeArea,
      administrativeAreaSlug: requireValue(
        row.area_segment,
        "area segment",
        row.path,
      ),
    };
    if (row.level === "administrative_area") {
      const kind = kindByAreaPath.get(row.path)!;
      return {
        ...base,
        ...areaFields,
        administrativeAreaKind: kind,
        administrativeAreaPlural: administrativeAreaPluralFor(kind),
        children: childrenByParent.get(row.path) ?? [],
      };
    }
    return {
      ...base,
      ...areaFields,
      agencies: agenciesByPlace.get(row.path) ?? [],
    };
  });
};

export const loadLocationBuildPayloads = async () => {
  locationPayloadCache ??= withDb(async (client) => {
    const locations = (
      await client.query<LocationRow>(
        `
          select l.path, l.location_path_id, l.level, l.display_name,
                 l.parent_path, l.state_name,
                 l.state_segment, l.area_name, l.area_segment, l.agency_count,
                 l.current_personnel_count, l.report_count, l.civil_case_count,
                 l.child_count, l.map_latitude, l.map_longitude,
                 l.map_min_latitude, l.map_min_longitude, l.map_max_latitude,
                 l.map_max_longitude,
                 (
                   select list_path.path from public.page_path list_path
                   where list_path.entity_kind = 'LocationPath'
                     and list_path.entity_id = l.location_path_id
                     and list_path.page_type = 'location_list'
                     and list_path.status = 'published'
                 ) as list_path
          from public.site_location_page l
          join public.page_path location_path
            on location_path.entity_kind = 'LocationPath'
           and location_path.entity_id = l.location_path_id
           and location_path.page_type = 'location'
           and location_path.status = 'published'
          order by l.path
        `,
      )
    ).rows;
    const agencies = (
      await client.query<AgencyRow>(
        `
          select agency_id, name, slug, path, place_path, area_name, address,
                 city, latitude, longitude, current_personnel_count,
                 report_count, civil_case_count
          from public.site_agency_page
          order by place_path, name, agency_id
        `,
      )
    ).rows;
    const topics = (
      await client.query<TopicRow>(
        `
          select topic_path.path, t.scope_path, t.topic
          from public.site_topic_page t
          join public.page_path topic_path
            on topic_path.path = t.path
           and topic_path.page_type = 'topic'
           and topic_path.status = 'published'
          where t.scope_kind in ('state', 'administrative_area', 'place')
          order by t.scope_path, t.topic
        `,
      )
    ).rows;
    return buildLocationPayloads(locations, agencies, topics);
  }).catch((error: unknown) => {
    locationPayloadCache = null;
    throw error;
  });

  return locationPayloadCache;
};

export const loadReportSummaryBuildPayloads = async () => {
  reportSummaryPayloadCache ??= withDb(async (client) => {
    const reports = (
      await client.query<{
        address: string | null;
        area_name: string;
        area_segment: string;
        day: string;
        incident_date: string;
        latitude: number | null;
        location_path_id: string | null;
        longitude: number | null;
        month: string;
        path: string;
        place_level: string;
        place_name: string;
        place_path: string;
        place_segment: string;
        review_id: string;
        slug: string;
        state_name: string;
        state_segment: string;
        title: string;
        year: string;
      }>(
        `
          select r.review_id, r.slug, r.title, r.address, r.latitude,
                 r.longitude, report_path.path, r.place_path, r.place_name,
                 r.place_segment, r.place_level, r.area_name, r.area_segment,
                 r.state_name, r.state_segment, r.incident_date::text,
                 r.year, r.month, r.day, place.location_path_id
          from public.site_report_page r
          left join public.location_path place on place.path = r.place_path
          join public.page_path report_path
            on report_path.page_type = 'report'
           and report_path.entity_kind = 'Review'
           and report_path.entity_id = r.review_id
           and report_path.status = 'published'
          order by r.incident_date desc, r.review_id
        `,
      )
    ).rows;
    return reports.map((report): ReportSummaryPayload => {
      if (report.place_level !== "place") {
        throw new Error(
          `Report ${report.review_id} is at ${report.place_level} level, not a place.`,
        );
      }
      if (report.location_path_id === null) {
        throw new Error(
          `Report ${report.review_id} place ${report.place_path} has no location_path row.`,
        );
      }
      return {
        address: report.address,
        administrativeAreaName: report.area_name,
        administrativeAreaSlug: report.area_segment,
        canonicalPath: report.path,
        day: report.day,
        id: report.review_id,
        incidentDate: report.incident_date,
        latitude: report.latitude,
        locationPath: report.place_path,
        locationPathId: report.location_path_id,
        longitude: report.longitude,
        month: report.month,
        placeName: report.place_name,
        placeSlug: report.place_segment,
        slug: report.slug,
        state: report.state_segment,
        stateName: report.state_name,
        title: report.title,
        year: report.year,
      };
    });
  }).catch((error: unknown) => {
    reportSummaryPayloadCache = null;
    throw error;
  });

  return reportSummaryPayloadCache;
};

// The report summary whose published `report` page_path row has this exact
// path. A report page with no summary row fails.
export const loadReportSummaryByPath = async (path: string) => {
  const report = (await loadReportSummaryBuildPayloads()).find(
    (candidate) => candidate.canonicalPath === path,
  );
  if (!report) {
    throw new Error(`Report ${path} has no report summary row.`);
  }
  return report;
};

// One row per report page with a published `report` page_path row: the route
// parameters from the report view's own segment columns, and the page's path.
export type ReportPageRoute = {
  administrativeArea: string;
  category: string;
  day: string;
  month: string;
  path: string;
  place: string;
  slug: string;
  year: string;
};

export const loadReportPageRoutes = async (): Promise<ReportPageRoute[]> =>
  withDb(async (client) => {
    const rows = (
      await client.query<{
        area_segment: string;
        day: string;
        month: string;
        path: string;
        place_level: string;
        place_segment: string;
        review_id: string;
        slug: string;
        state_segment: string;
        year: string;
      }>(
        `
          select v.review_id, v.slug, v.place_level, v.state_segment,
                 v.area_segment, v.place_segment, v.year, v.month, v.day,
                 report_path.path
          from public.site_report_page v
          join public.page_path report_path
            on report_path.page_type = 'report'
           and report_path.entity_kind = 'Review'
           and report_path.entity_id = v.review_id
           and report_path.status = 'published'
          order by report_path.path
        `,
      )
    ).rows;
    return rows.map((row) => {
      if (row.place_level !== "place") {
        throw new Error(
          `Report ${row.review_id} is at ${row.place_level} level, not a place.`,
        );
      }
      return {
        administrativeArea: row.area_segment,
        category: row.state_segment,
        day: row.day,
        month: row.month,
        path: row.path,
        place: row.place_segment,
        slug: row.slug,
        year: row.year,
      };
    });
  });

// One row per report archive route with a published page_path row: the
// `reports/` topic page of a scope (page_type topic) and its dated pages
// (page_type report_archive). Each row's reports come from
// site_report_archive_report.
export const loadReportArchiveRows = async () => {
  reportArchiveCache ??= withDb(async (client) => {
    const dated = (
      await client.query<{
        location_path_id: string | null;
        path: string;
        scope_level: ReportArchiveRow["scopeLevel"];
      }>(
        `
          select a.path, a.scope_level, scope.location_path_id
          from public.site_report_archive_page a
          left join public.location_path scope on scope.path = a.scope_path
          where exists (
            select 1 from public.page_path archive_path
            where archive_path.path = a.path
              and archive_path.page_type = 'report_archive'
              and archive_path.status = 'published'
          )
          order by a.path
        `,
      )
    ).rows;
    const base = (
      await client.query<{
        location_path_id: string | null;
        path: string;
        scope_kind: ReportArchiveRow["scopeLevel"];
        scope_path: string;
      }>(
        `
          select t.path, t.scope_kind, t.scope_path, scope.location_path_id
          from public.site_topic_page t
          left join public.location_path scope on scope.path = t.scope_path
          where t.topic = 'reports'
            and t.scope_kind in ('state', 'administrative_area', 'place')
            and exists (
              select 1 from public.page_path topic_path
              where topic_path.path = t.path
                and topic_path.page_type = 'topic'
                and topic_path.status = 'published'
            )
          order by t.path
        `,
      )
    ).rows;
    const links = (
      await client.query<{
        archive_level: string;
        archive_path: string;
        report_path: string;
        scope_path: string;
      }>(
        `
          select archive_path, archive_level, scope_path, report_path
          from public.site_report_archive_report
          order by archive_path, report_path
        `,
      )
    ).rows;
    const scopeLocationPathId = (row: {
      location_path_id: string | null;
      path: string;
    }) => {
      if (row.location_path_id === null) {
        throw new Error(
          `Report archive ${row.path} has no location_path row for its scope.`,
        );
      }
      return row.location_path_id;
    };
    const byArchive = new Map<string, string[]>();
    const byScope = new Map<string, string[]>();
    for (const link of links) {
      byArchive.set(link.archive_path, [
        ...(byArchive.get(link.archive_path) ?? []),
        link.report_path,
      ]);
      if (link.archive_level === "year") {
        byScope.set(link.scope_path, [
          ...(byScope.get(link.scope_path) ?? []),
          link.report_path,
        ]);
      }
    }
    return [
      ...base.map((row): ReportArchiveRow => ({
        locationPathId: scopeLocationPathId(row),
        path: row.path,
        reportPaths: byScope.get(row.scope_path) ?? [],
        scopeLevel: row.scope_kind,
      })),
      ...dated.map((row): ReportArchiveRow => ({
        locationPathId: scopeLocationPathId(row),
        path: row.path,
        reportPaths: byArchive.get(row.path) ?? [],
        scopeLevel: row.scope_level,
      })),
    ];
  }).catch((error: unknown) => {
    reportArchiveCache = null;
    throw error;
  });

  return reportArchiveCache;
};

let locationPagePathCache: Promise<Set<string>> | null = null;

// The published page_path paths of location, location topic and report
// archive pages: the pages a report archive breadcrumb may link to.
export const loadPublishedLocationPagePaths = () => {
  locationPagePathCache ??= withDb(
    async (client) =>
      new Set(
        (
          await client.query<{ path: string }>(
            `select path from public.page_path
           where entity_kind = 'LocationPath'
             and page_type in ('location', 'topic', 'report_archive')
             and status = 'published'`,
          )
        ).rows.map((row) => row.path),
      ),
  ).catch((error: unknown) => {
    locationPagePathCache = null;
    throw error;
  });
  return locationPagePathCache;
};

// One row per state that has an agency page: the states the home map links.
export const loadStateMapRows = () =>
  withDb(async (client): Promise<StateMapRow[]> =>
    (
      await client.query<{
        agency_count: number;
        display_name: string;
        path: string;
        state_code: string;
      }>(
        `
          select state_code, path, display_name, agency_count
          from public.site_state_map
          order by state_code
        `,
      )
    ).rows.map((row) => ({
      agencyCount: row.agency_count,
      displayName: row.display_name,
      path: row.path,
      stateCode: row.state_code,
    })),
  );
