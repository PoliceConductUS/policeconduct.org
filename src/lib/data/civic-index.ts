import type {
  LocationAgencyPayload,
  LocationCoveragePayload,
  LocationPagePayload,
  LocationTopic,
} from "./build-payloads.js";
import { metricLabels } from "../metric-vocabulary.js";

export const civicIndexCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export type CivicIndexLevel = "state" | "administrative_area" | "place";

export type CivicIndexScope =
  "state" | "administrative_area" | "place" | "agency";

export type CivicScopedTopicKind = "civil-cases";

export type CivicTopicRole = "budget" | "liability" | "civil" | "neutral";

/**
 * Scope vocabulary for the volunteer contribution link's query context
 * (openspec redesign-civic-index-to-production, "Metric availability
 * states": "the contribution link includes ... the source page path and
 * the applicable scope type such as state, county, place, agency, or
 * personnel"). Mirrors this codebase's own level/topic vocabulary rather
 * than the spec's illustrative "county" (this repo calls it
 * `administrative_area`, since not every such area is a county).
 */
export type VolunteerScope =
  | "state"
  | "administrative_area"
  | "place"
  | "agency"
  | "personnel"
  | "federal";

const lastPathSegment = (path: string) => {
  const segment = path.split("/").filter(Boolean).pop();
  if (!segment) {
    throw new Error(`Expected a non-empty path segment in ${path}.`);
  }
  return segment;
};

/**
 * Builds the `/volunteer/` contribution link for an empty metric, with
 * enough query context for the volunteer page to eventually prefill the
 * related geography, agency, or personnel record: the page the visitor was
 * on (`source`), the scope type, and an entity identifier keyed by that
 * same scope name (e.g. `scope=agency&agency=hpd-tx`).
 */
export const buildHelpCollectHref = (
  pagePath: string,
  scope: VolunteerScope,
  entitySlug: string,
) => {
  const params = new URLSearchParams();
  params.set("source", pagePath);
  params.set("scope", scope);
  params.set(scope, entitySlug);
  return `/volunteer/?${params.toString()}`;
};

/**
 * One cell in the merged stat band: the recorded count, with an href when the
 * count drills down. Personnel is never linked at state/county/place scope:
 * rosters are only browsable per agency.
 */
export type CivicStatCell = {
  key: string;
  label: string;
  value: string;
  meta?: string;
  href?: string;
  actionLabel?: string;
  role?: CivicTopicRole;
};

export type CivicJumpCell = {
  // The browse-all link, or null when no list page is published.
  browse: { href: string; label: string } | null;
  count: string;
  label: string;
  options: { href: string; label: string }[];
  placeholder: string;
  selectLabel: string;
};

export type CivicPendingTopic = {
  gloss: string;
  help: { href: string; label: string };
  key: string;
  label: string;
  role: CivicTopicRole;
};

export type CivicIndexRow = {
  href: string;
  label: string;
};

export type CivicIndexModel = {
  breadcrumbs: { current?: boolean; href?: string; label: string }[];
  description: string;
  jumpCell: CivicJumpCell;
  jurisdictionLabel: string;
  level: CivicIndexLevel;
  /** The location row's own location_path_id; a federal index has none. */
  locationPathId?: string;
  pagePath: string;
  pendingTopics: CivicPendingTopic[];
  rows: CivicIndexRow[];
  statCells: CivicStatCell[];
  title: string;
};

const getLocationParts = (location: LocationPagePayload) =>
  location.path.split("/").filter(Boolean);

const getStateSlug = (location: LocationPagePayload) => {
  const stateSlug = getLocationParts(location)[0];

  if (!stateSlug) {
    throw new Error(
      `Expected state path segment for location ${location.path}.`,
    );
  }

  return stateSlug;
};

const requireChildren = (location: LocationPagePayload) => {
  if (!location.children) {
    throw new Error(
      `Expected children payload array for ${location.level} page at ${location.path}.`,
    );
  }

  return location.children;
};

const requireAgencies = (location: LocationPagePayload) => {
  if (!location.agencies) {
    throw new Error(
      `Expected agencies payload array for ${location.level} page at ${location.path}.`,
    );
  }

  return location.agencies;
};

// Breadcrumb links to a parent or state page exist only when that page is
// published; otherwise the label renders as text.
const parentHref = (location: LocationPagePayload) =>
  location.parentPagePath ?? undefined;

const stateHref = (location: LocationPagePayload) =>
  location.statePagePath ?? undefined;

const buildRows = (
  entries: { label: string; path: string }[],
): CivicIndexRow[] =>
  entries
    .map(({ label, path }) => ({ href: path, label }))
    .sort((a, b) => civicIndexCollator.compare(a.label, b.label));

const buildAgencyRows = (agencies: LocationAgencyPayload[]) =>
  buildRows(agencies.map(({ name, path }) => ({ label: name, path })));

const formatMetricValue = (value: number) => value.toLocaleString("en-US");

type StatCellsInput = {
  coverage: LocationCoveragePayload;
  scope: Exclude<CivicIndexScope, "agency">;
  topicPaths: Partial<Record<LocationTopic, string>>;
};

/**
 * The merged stat band for geography pages: coverage facts and drill-down
 * links are the same cells. Each cell shows the recorded count, including 0.
 */
export const buildStatCells = ({
  coverage,
  scope,
  topicPaths,
}: StatCellsInput): CivicStatCell[] => {
  const { agencies, civilCases, personnel, reports } = coverage;

  const cells: CivicStatCell[] = [];

  if (scope !== "place") {
    cells.push({
      key: "agencies",
      label: metricLabels.agencies,
      value: formatMetricValue(agencies),
      meta: scope === "state" ? "Statewide" : "Countywide",
    });
  }

  cells.push({
    key: "personnel",
    label: metricLabels.personnelRecords,
    value: formatMetricValue(personnel),
    meta: "Currently serving",
  });

  cells.push({
    key: "reports",
    label: metricLabels.reports,
    value: formatMetricValue(reports),
    meta: "Shared by the public",
    // A drill-down page exists only where intake publishes its topic page.
    ...(topicPaths.reports
      ? {
          href: topicPaths.reports,
          actionLabel: "View reports →",
        }
      : {}),
  });

  cells.push({
    key: "civil_cases",
    label: metricLabels.civilCases,
    value: formatMetricValue(civilCases),
    meta: "Court records",
    role: "civil",
    ...(topicPaths["civil-cases"]
      ? {
          href: topicPaths["civil-cases"],
          actionLabel: "View civil cases →",
        }
      : {}),
  });

  return cells;
};

export const buildPendingTopics = (
  pagePath: string,
  scope: VolunteerScope,
  entitySlug: string,
): CivicPendingTopic[] => {
  const help = {
    href: buildHelpCollectHref(pagePath, scope, entitySlug),
    label: "Help collect this →",
  };

  return [
    {
      key: "budget",
      label: metricLabels.budget,
      gloss: "Yearly department spending",
      role: "budget",
      help,
    },
    {
      key: "liability-costs",
      label: metricLabels.liabilityCosts,
      gloss: "Payouts in police-conduct cases",
      role: "liability",
      help,
    },
    {
      key: "fatal-force-incidents",
      label: metricLabels.fatalForceIncidents,
      gloss: "Deaths involving police",
      role: "neutral",
      help,
    },
    {
      key: "outcomes-by-income",
      label: metricLabels.outcomesByIncome,
      gloss: "Case results by neighborhood income",
      role: "neutral",
      help,
    },
  ];
};

type JumpCellInput = {
  listPath: string | null;
  rows: CivicIndexRow[];
  singular: string;
  plural: string;
};

const buildJumpCell = ({
  listPath,
  rows,
  singular,
  plural,
}: JumpCellInput): CivicJumpCell => ({
  // The list route exists only where intake publishes its location_list row.
  browse: listPath
    ? {
        href: listPath,
        label: `Browse all ${formatMetricValue(rows.length)} ${plural.toLowerCase()} →`,
      }
    : null,
  count: formatMetricValue(rows.length),
  label: plural,
  options: rows.map((row) => ({ href: row.href, label: row.label })),
  placeholder: `Choose ${singular.toLowerCase()}…`,
  selectLabel: singular,
});

export const buildStateCivicIndex = async (
  state: LocationPagePayload,
): Promise<CivicIndexModel> => {
  const areaPlural = state.administrativeAreaPlural!;
  const children = requireChildren(state);
  const rows = buildRows(children);
  const stateSlug = getStateSlug(state);
  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: state.stateLabel, href: state.path, current: true },
    ],
    description: `Public records of police conduct in ${state.stateLabel} — ${formatMetricValue(rows.length)} ${areaPlural.toLowerCase()}, with agencies, personnel, experience reports, and civil cases. All Conduct, not just misconduct.`,
    jumpCell: buildJumpCell({
      listPath: state.listPath,
      rows,
      singular: "county",
      plural: areaPlural,
    }),
    jurisdictionLabel: "Police conduct",
    level: "state",
    locationPathId: state.locationPathId,
    pagePath: state.path,
    pendingTopics: buildPendingTopics(state.path, "state", stateSlug),
    rows,
    statCells: buildStatCells({
      coverage: state.coverage,
      topicPaths: state.topicPaths,
      scope: "state",
    }),
    title: `${state.stateLabel} Police Records | PoliceConduct.org`,
  };
};

export const buildAdministrativeAreaCivicIndex = async (
  area: LocationPagePayload,
): Promise<CivicIndexModel> => {
  const children = requireChildren(area);
  const rows = buildRows(children);
  const areaSlug = lastPathSegment(area.path);
  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: area.stateLabel, href: parentHref(area) },
      { label: area.administrativeArea!, href: area.path, current: true },
    ],
    description: `Public records of police conduct across ${area.administrativeArea}, ${area.stateLabel} — ${formatMetricValue(rows.length)} places, with agencies, personnel, experience reports, and civil cases.`,
    jumpCell: buildJumpCell({
      listPath: area.listPath,
      rows,
      singular: "place",
      plural: "Places",
    }),
    jurisdictionLabel: "Police conduct",
    level: "administrative_area",
    locationPathId: area.locationPathId,
    pagePath: area.path,
    pendingTopics: buildPendingTopics(
      area.path,
      "administrative_area",
      areaSlug,
    ),
    rows,
    statCells: buildStatCells({
      coverage: area.coverage,
      topicPaths: area.topicPaths,
      scope: "administrative_area",
    }),
    title: `${area.administrativeArea}, ${area.stateLabel} Police Records | PoliceConduct.org`,
  };
};

export const buildPlaceCivicIndex = async (
  place: LocationPagePayload,
): Promise<CivicIndexModel> => {
  const agencies = requireAgencies(place);
  const rows = buildAgencyRows(agencies);
  const placeSlug = lastPathSegment(place.path);
  const stateCode = getStateSlug(place).toUpperCase();
  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: place.stateLabel, href: stateHref(place) },
      { label: place.administrativeArea!, href: parentHref(place) },
      { label: place.displayName, href: place.path, current: true },
    ],
    description: `Public records of police conduct in ${place.displayName}, ${place.administrativeArea}, ${place.stateLabel} — ${formatMetricValue(rows.length)} law enforcement ${rows.length === 1 ? "agency" : "agencies"} and their personnel, experience reports, and civil cases.`,
    jumpCell: buildJumpCell({
      listPath: place.listPath,
      rows,
      singular: "agency",
      plural: "Agencies",
    }),
    jurisdictionLabel: "Police conduct",
    level: "place",
    locationPathId: place.locationPathId,
    pagePath: place.path,
    pendingTopics: buildPendingTopics(place.path, "place", placeSlug),
    rows,
    statCells: buildStatCells({
      coverage: place.coverage,
      topicPaths: place.topicPaths,
      scope: "place",
    }),
    title: `${place.displayName}, ${place.administrativeArea}, ${stateCode} Police Records | PoliceConduct.org`,
  };
};
