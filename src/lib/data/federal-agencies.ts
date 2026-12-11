import {
  buildPendingTopics,
  civicIndexCollator,
  type CivicIndexModel,
} from "#src/lib/data/civic-index.js";
import { withDb } from "#src/lib/db.js";
import {
  metricLabels,
  metricVisuals,
  type MetricAccent,
  type MetricIcon,
} from "#src/lib/metric-vocabulary.js";

const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

// A civil case linked to several agencies counts once in any total.
const distinctCivilCaseIds = (items: { civilCaseIds: string[] }[]) => [
  ...new Set(items.flatMap((item) => item.civilCaseIds)),
];

export type FederalAgencySummary = {
  branchCount: number;
  /** Unlinked subcount: people with a Current assignment. */
  currentPersonnelCount: number;
  civilCaseCount: number;
  civilCaseIds: string[];
  id: string;
  name: string;
  path: string;
  personnelCount: number;
  reportCount: number;
  slug: string;
};

export type FederalAgencyBranch = {
  address?: string | null;
  administrativeArea?: string | null;
  city?: string | null;
  civilCaseCount: number;
  id: string;
  name: string;
  /** The office's agency page path, or null when that page is not published. */
  path: string | null;
  personnelCount: number;
  reportCount: number;
  state?: string | null;
};

// The topics whose route /federal/{slug}/{topic}/ has a page_path topic row.
export type FederalAgencyListTopicKind =
  "personnel" | "reports" | "civil-cases";

export type FederalAgencyDetail = FederalAgencySummary & {
  branches: FederalAgencyBranch[];
  /** Each topic's published page_path path; absent when not published. */
  topicPaths: Partial<Record<FederalAgencyListTopicKind, string>>;
};

export type FederalAgencyIndexColumn = {
  key: string;
  label: string;
  numeric?: boolean;
};

export type FederalAgencyIndexMetric = {
  actionLabel?: string;
  actionKind?: "link" | "button";
  accent: MetricAccent;
  detail: string;
  href?: string;
  icon: MetricIcon;
  key: string;
  label: string;
  value: string;
};

export type FederalAgencyIndexRow = {
  href: string | null;
  label: string;
  searchText: string;
  values: Record<string, number | string | null>;
};

export type FederalAgencyIndexModel = {
  breadcrumbs: { current?: boolean; href: string; label: string }[];
  charts: string[];
  columns: FederalAgencyIndexColumn[];
  description: string;
  heading: string;
  metrics: FederalAgencyIndexMetric[];
  pagePath: string;
  rows: FederalAgencyIndexRow[];
  rowsLabel: string;
  /**
   * True only for a single federal agency's own detail page, where `rows`
   * are that agency's field offices (`FederalAgencyBranch[]`), not a
   * browse/hierarchy listing of other federal agency groups. Distinguishes
   * the "Field offices" record-table + TableScroll rendering (task 3)
   * from the generic hierarchy table shared by the top-level federal list
   * and federal topic pages, which this flag leaves untouched.
   */
  isFieldOfficesTable?: boolean;
  searchLabel: string;
  searchPlaceholder: string;
  title: string;
};

export type FederalAgencyTopicKind =
  | "personnel"
  | "reports"
  | "budget"
  | "civil-cases"
  | "liability-costs"
  | "outcomes-by-income";

const formatCount = (value: number) => value.toLocaleString("en-US");

const formatLocation = (branch: FederalAgencyBranch) =>
  [branch.city, branch.administrativeArea, branch.state]
    .filter(Boolean)
    .join(", ");

const isFederalFinancialTopic = (kind: FederalAgencyTopicKind) =>
  kind === "budget" || kind === "liability-costs";

const federalTopicConfig = {
  personnel: {
    label: metricLabels.personnel,
    describe: (scope) => `Personnel at ${scope}.`,
    charts: ["Personnel Over Time", "Personnel by Child Agency", "Record Mix"],
  },
  reports: {
    label: metricLabels.reports,
    describe: (scope) => `Public reports that name personnel of ${scope}.`,
    charts: ["Reports Over Time", "Reports by Child Agency", "Record Mix"],
  },
  budget: {
    label: metricLabels.budget,
    describe: (scope) => `Budget records for ${scope}.`,
    charts: [
      "Budget Over Time",
      "Revenue Sources Over Time",
      "Budget Allocation",
    ],
  },
  "civil-cases": {
    label: metricLabels.civilCases,
    describe: (scope) => `Civil cases that name personnel of ${scope}.`,
    charts: ["Civil Cases Over Time", "Case Types", "Cases by Child Agency"],
  },
  "liability-costs": {
    label: metricLabels.liabilityCosts,
    describe: (scope) => `Liability cost records for ${scope}.`,
    charts: [
      "Liability Costs Over Time",
      "Cost Components Over Time",
      "Payment Source Breakdown",
    ],
  },
  "outcomes-by-income": {
    label: metricLabels.outcomesByIncome,
    describe: (scope) => `Case outcomes by income band for ${scope}.`,
    charts: [],
  },
} satisfies Record<
  FederalAgencyTopicKind,
  { charts: string[]; describe: (scope: string) => string; label: string }
>;

const generalFederalCharts = [
  "Record Activity Over Time",
  "Record Mix",
  "Linked Agencies",
];

const topicMetricsFor = (
  kind: FederalAgencyTopicKind,
  totals: {
    civilCases: number;
    leafAgencies: number;
    personnel: number;
    reports: number;
  },
): FederalAgencyIndexMetric[] => {
  if (kind === "personnel") {
    return [
      {
        ...metricVisuals.personnel,
        detail: "People linked to these agencies",
        key: "personnel",
        actionKind: "button",
        value: formatCount(totals.personnel),
      },
      {
        ...metricVisuals.personnelRecords,
        detail: "Personnel records at these agencies",
        key: "personnelRecords",
        value: formatCount(totals.personnel),
      },
      {
        ...metricVisuals.agencies,
        detail: "Where personnel have worked",
        key: "assignments",
        value: "--",
      },
      {
        ...metricVisuals.reports,
        detail: "Reports that name these agencies' personnel",
        key: "reports",
        value: formatCount(totals.reports),
      },
      {
        ...metricVisuals.latestPersonnelUpdate,
        detail: "Most recent change to a personnel record",
        key: "latestPersonnelUpdate",
        value: "--",
      },
    ];
  }

  if (kind === "reports") {
    return [
      {
        ...metricVisuals.reports,
        detail: "Reports that name these agencies' personnel",
        key: "reports",
        actionKind: "button",
        value: formatCount(totals.reports),
      },
      {
        ...metricVisuals.childAgencies,
        detail: "Linked agency records",
        key: "leafAgencies",
        value: formatCount(totals.leafAgencies),
      },
      {
        ...metricVisuals.personnel,
        detail: "People linked to these agencies",
        key: "personnel",
        value: formatCount(totals.personnel),
      },
      {
        ...metricVisuals.latestRecordedYear,
        detail: "Year of the most recent report",
        key: "latestRecordedYear",
        value: "--",
      },
    ];
  }

  if (kind === "civil-cases") {
    return [
      {
        ...metricVisuals.civilCases,
        detail: "Cases that name these agencies' personnel",
        key: "civilCases",
        actionKind: "button",
        value: formatCount(totals.civilCases),
      },
      {
        ...metricVisuals.caseTypes,
        detail: "Kinds of claims in these cases",
        key: "caseTypes",
        value: "--",
      },
      {
        ...metricVisuals.caseOutcomes,
        detail: "How these cases ended",
        key: "caseOutcomes",
        value: "--",
      },
      {
        ...metricVisuals.reports,
        detail: "Reports that name these agencies' personnel",
        key: "reports",
        value: formatCount(totals.reports),
      },
      {
        ...metricVisuals.latestCaseActivity,
        detail: "Most recent filing or ruling",
        key: "latestCaseActivity",
        value: "--",
      },
    ];
  }

  if (kind === "budget") {
    return [
      {
        ...metricVisuals.budget,
        detail: "Total budget",
        key: "budget",
        actionKind: "button",
        value: "$--",
      },
      {
        ...metricVisuals.operatingSpend,
        detail: "Day-to-day spending",
        key: "operatingSpend",
        value: "$--",
      },
      {
        ...metricVisuals.overtime,
        detail: "Overtime pay",
        key: "overtime",
        value: "$--",
      },
      {
        ...metricVisuals.reports,
        detail: "Reports that name these agencies' personnel",
        key: "reports",
        value: formatCount(totals.reports),
      },
      {
        ...metricVisuals.latestFiscalYear,
        detail: "Most recent budget year",
        key: "latestFiscalYear",
        value: "--",
      },
    ];
  }

  if (kind === "outcomes-by-income") {
    return [];
  }

  return [
    {
      ...metricVisuals.liabilityCosts,
      detail: "Claims, settlements and judgments paid",
      key: "liabilityCosts",
      actionKind: "button",
      value: "$--",
    },
    {
      ...metricVisuals.settlements,
      detail: "Paid to settle claims",
      key: "settlements",
      value: "$--",
    },
    {
      ...metricVisuals.judgments,
      detail: "Paid after court judgments",
      key: "judgments",
      value: "$--",
    },
    {
      ...metricVisuals.reports,
      detail: "Reports that name these agencies' personnel",
      key: "reports",
      value: formatCount(totals.reports),
    },
    {
      ...metricVisuals.latestRecordedYear,
      detail: "Year of the most recent payment",
      key: "latestRecordedYear",
      value: "--",
    },
  ];
};

// personnel_count is intake's distinct personnel with an agency_personnel row at
// any of the agency's offices. current_personnel_count is an unlinked
// subcount, shown beside the total and never linked.
const loadFederalAgencySummaryRows = async (slug: string | null) => {
  const rows = await withDb(async (client) => {
    return (
      await client.query(
        `
          select
            fp.federal_agency_id as id,
            fp.name,
            fp.slug,
            page.path,
            fp.branch_count,
            fp.report_count,
            fp.civil_case_count,
            fp.current_personnel_count,
            fp.personnel_count,
            coalesce(
              (
                select array_agg(distinct scope.civil_case_id)
                from public.site_civil_case_scope scope
                where scope.scope_path = page.path
                  and scope.scope_level = 'federal_agency'
              ),
              '{}'
            ) as civil_case_ids
          from public.site_federal_agency_page fp
          join public.page_path page
            on page.page_type = 'federal_agency'
           and page.entity_kind = 'FederalAgency'
           and page.entity_id = fp.federal_agency_id
           and page.status = 'published'
          where $1::text is null or fp.slug = $1
          order by fp.name
        `,
        [slug],
      )
    ).rows;
  });

  return rows
    .map(
      (row: {
        id: string;
        name: string;
        slug: string;
        path: string;
        branch_count: number;
        civil_case_count: number;
        civil_case_ids: string[];
        current_personnel_count: number;
        personnel_count: number;
        report_count: number;
      }): FederalAgencySummary => ({
        branchCount: row.branch_count,
        civilCaseCount: row.civil_case_count,
        currentPersonnelCount: row.current_personnel_count,
        civilCaseIds: row.civil_case_ids,
        id: String(row.id),
        name: String(row.name),
        path: String(row.path),
        personnelCount: row.personnel_count,
        reportCount: row.report_count,
        slug: String(row.slug),
      }),
    )
    .sort((left, right) => nameCollator.compare(left.name, right.name));
};

export const loadFederalAgencySummaries = () =>
  loadFederalAgencySummaryRows(null);

export const loadFederalAgencyDetailBySlug = async (slug: string) => {
  const [totals] = await loadFederalAgencySummaryRows(slug);
  if (!totals) return null;

  const { rows, topicPages } = await withDb(async (client) => ({
    rows: (
      await client.query(
        `
          select
            branch.agency_id as id,
            branch.name,
            branch.agency_path as path,
            branch.address,
            branch.place_name as city,
            branch.state,
            branch.area_name as administrative_area,
            counts.personnel_count,
            branch.report_count,
            branch.civil_case_count
          from public.site_federal_branch branch
          join public.site_agency_count counts
            on counts.agency_id = branch.agency_id
          where branch.federal_agency_id = $1
          order by branch.state, branch.place_name, branch.name
        `,
        [totals.id],
      )
    ).rows,
    // The agency's published topic pages (personnel/, reports/, civil-cases/).
    topicPages: (
      await client.query<{ path: string }>(
        `select topic.path
         from public.page_path topic
         where topic.page_type = 'topic'
           and topic.entity_kind = 'FederalAgency'
           and topic.entity_id = $1
           and topic.status = 'published'`,
        [totals.id],
      )
    ).rows,
  }));

  const branches: FederalAgencyBranch[] = rows.map(
    (branch: {
      id: string;
      name: string;
      path: string | null;
      address: string | null;
      city: string | null;
      state: string | null;
      administrative_area: string | null;
      personnel_count: number;
      report_count: number;
      civil_case_count: number;
    }): FederalAgencyBranch => ({
      address: branch.address || null,
      administrativeArea: branch.administrative_area || null,
      city: branch.city || null,
      civilCaseCount: branch.civil_case_count,
      id: String(branch.id),
      name: String(branch.name),
      path: branch.path,
      personnelCount: branch.personnel_count,
      reportCount: branch.report_count,
      state: branch.state || null,
    }),
  );

  // Each topic link is the topic's published page_path path, keyed by the
  // segment after the agency path.
  const topicPaths: FederalAgencyDetail["topicPaths"] = Object.fromEntries(
    topicPages.map(({ path }) => [path.slice(totals.path.length, -1), path]),
  );

  return {
    ...totals,
    branchCount: branches.length,
    branches,
    topicPaths,
  } satisfies FederalAgencyDetail;
};

// A federal agency topic route is built exactly when its own page_path row
// (page_type 'topic') is published.
export const loadFederalAgencyStaticPathsForTopic = async (
  kind: FederalAgencyListTopicKind,
) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{ path: string }>(
          `select agency.path
           from public.page_path agency
           join public.page_path topic
             on topic.page_type = 'topic'
            and topic.entity_kind = 'FederalAgency'
            and topic.entity_id = agency.entity_id
            and topic.status = 'published'
            and topic.path = agency.path || $1 || '/'
           where agency.page_type = 'federal_agency'
             and agency.entity_kind = 'FederalAgency'
             and agency.status = 'published'
           order by agency.path`,
          [kind],
        )
      ).rows,
  );
  return rows.map(({ path }) => {
    const parts = path.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0] !== "federal") {
      throw new Error(`Federal agency page path ${path} is malformed.`);
    }
    return { params: { slug: parts[1] } };
  });
};

// Reloads a federal agency topic page by its exact stored page_path path.
export const loadFederalAgencyTopicPage = async (
  slug: string,
  kind: FederalAgencyListTopicKind,
) => {
  const path = `/federal/${slug}/${kind}/`;
  const federalAgency = await loadFederalAgencyDetailBySlug(slug);
  if (!federalAgency || federalAgency.topicPaths[kind] !== path) {
    throw new Error(
      `Federal agency topic route ${path} has no published page_path row.`,
    );
  }
  return federalAgency;
};

export const buildFederalCivicIndex = (
  federalAgencies: FederalAgencySummary[],
): CivicIndexModel => {
  const pagePath = "/federal/";
  const totals = federalAgencies.reduce(
    (accumulator, agency) => ({
      ...accumulator,
      personnel: accumulator.personnel + agency.personnelCount,
      reports: accumulator.reports + agency.reportCount,
    }),
    {
      civilCases: distinctCivilCaseIds(federalAgencies).length,
      personnel: 0,
      reports: 0,
    },
  );
  const count = (value: number) => value.toLocaleString("en-US");
  const rows = federalAgencies
    .map((agency) => ({
      href: agency.path,
      label: agency.name,
      searchText: agency.name,
      values: {},
    }))
    .sort((a, b) => civicIndexCollator.compare(a.label, b.label));

  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Federal", href: pagePath, current: true },
    ],
    columns: [{ key: "label", label: "Federal agency" }],
    coverage: [
      {
        key: "agencies",
        label: metricLabels.agencies,
        value: federalAgencies.length,
      },
      {
        key: "personnel",
        label: metricLabels.personnel,
        value: totals.personnel,
      },
      { key: "reports", label: metricLabels.reports, value: totals.reports },
      {
        key: "civil_cases",
        label: metricLabels.civilCases,
        value: totals.civilCases,
      },
    ],
    description:
      "Public records for federal law enforcement agencies, their personnel, reports, and civil litigation.",
    drilldownLabel: "Federal records",
    indexLabel: "Federal agencies",
    jumpCell: {
      // No /federal/agencies/ route is built; the agencies are listed on
      // this page.
      browse: null,
      count: count(rows.length),
      label: metricLabels.agencies,
      options: rows.map((row) => ({ href: row.href, label: row.label })),
      placeholder: "Choose agency…",
      selectLabel: "Agency",
    },
    jurisdictionLabel: "Police conduct",
    level: "place",
    map: {
      bounds: null,
      description: "",
      emptyLabel: "",
      points: [],
      title: "",
    },
    pagePath,
    pendingTopics: buildPendingTopics(pagePath, "federal", "federal"),
    rows,
    statCells: [
      {
        key: "personnel",
        label: metricLabels.personnelRecords,
        value: count(totals.personnel),
        meta: "All personnel on record",
      },
      {
        key: "reports",
        label: metricLabels.reports,
        value: count(totals.reports),
        meta: "Shared by the public",
        href: totals.reports > 0 ? `${pagePath}reports/` : undefined,
        actionLabel: totals.reports > 0 ? "View reports →" : undefined,
      },
      {
        key: "civil_cases",
        label: metricLabels.civilCases,
        value: count(totals.civilCases),
        meta: "Court records",
        role: "civil",
        href: totals.civilCases > 0 ? `${pagePath}civil-cases/` : undefined,
        actionLabel: totals.civilCases > 0 ? "View civil cases →" : undefined,
      },
    ],
    title: "Federal Police Records | PoliceConduct.org",
  };
};

export const buildFederalAgencyIndexModel = (
  federalAgencies: FederalAgencySummary[],
): FederalAgencyIndexModel => {
  const pagePath = "/federal/";
  const rows = federalAgencies.map((agency) => ({
    href: agency.path,
    label: agency.name,
    searchText: agency.name,
    values: {
      civilCases: agency.civilCaseCount,
      leafAgencies: agency.branchCount,
      personnel: agency.personnelCount,
      reports: agency.reportCount,
    },
  }));
  const totals = federalAgencies.reduce(
    (accumulator, agency) => ({
      ...accumulator,
      leafAgencies: accumulator.leafAgencies + agency.branchCount,
      personnel: accumulator.personnel + agency.personnelCount,
      reports: accumulator.reports + agency.reportCount,
    }),
    {
      civilCases: distinctCivilCaseIds(federalAgencies).length,
      leafAgencies: 0,
      personnel: 0,
      reports: 0,
    },
  );

  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Federal", href: pagePath, current: true },
    ],
    charts: generalFederalCharts,
    columns: [
      { key: "label", label: "Federal agency" },
      { key: "leafAgencies", label: metricLabels.childAgencies, numeric: true },
      { key: "personnel", label: metricLabels.personnel, numeric: true },
      { key: "reports", label: metricLabels.reports, numeric: true },
      { key: "civilCases", label: metricLabels.civilCases, numeric: true },
    ],
    description:
      "Browse federal law-enforcement agency groups, linked child agencies, public reports, civil litigation, and personnel records currently available.",
    heading: "Federal",
    metrics: [
      {
        ...metricVisuals.federalAgencies,
        detail: "Federal grouping records",
        key: "parents",
        actionKind: "button",
        value: formatCount(federalAgencies.length),
      },
      {
        ...metricVisuals.childAgencies,
        detail: "Linked agency records",
        key: "leafAgencies",
        value: formatCount(totals.leafAgencies),
      },
      {
        ...metricVisuals.personnel,
        detail: "People linked to these agencies",
        key: "personnel",
        value: formatCount(totals.personnel),
      },
      {
        ...metricVisuals.civilCases,
        detail: "Cases that name these agencies' personnel",
        href: `${pagePath}civil-cases/`,
        actionLabel: "View details",
        key: "civilCases",
        value: formatCount(totals.civilCases),
      },
      {
        ...metricVisuals.reports,
        detail: "Reports that name these agencies' personnel",
        href: `${pagePath}reports/`,
        actionLabel: "View details",
        key: "reports",
        value: formatCount(totals.reports),
      },
    ],
    pagePath,
    rows,
    rowsLabel: "Federal agencies",
    searchLabel: "Jump to",
    searchPlaceholder: "Search federal agencies",
    title: "Federal Police Records | PoliceConduct.org",
  };
};

// A topic card links only to a published topic page; otherwise its count is
// text.
const topicLink = (path: string | undefined) =>
  path ? { href: path, actionLabel: "View details" } : {};

export const buildFederalAgencyDetailIndexModel = (
  federalAgency: FederalAgencyDetail,
): FederalAgencyIndexModel => ({
  breadcrumbs: [
    { label: "Home", href: "/" },
    { label: "Federal", href: "/federal/" },
    { label: federalAgency.name, href: federalAgency.path, current: true },
  ],
  charts: generalFederalCharts,
  columns: [
    { key: "label", label: "Field office" },
    { key: "location", label: "Location" },
    { key: "personnel", label: metricLabels.personnel, numeric: true },
    { key: "reports", label: metricLabels.reports, numeric: true },
    { key: "civilCases", label: metricLabels.civilCases, numeric: true },
  ],
  description: `${federalAgency.name} federal agency group and linked child agencies currently available.`,
  heading: federalAgency.name,
  metrics: [
    {
      ...metricVisuals.childAgencies,
      detail: "Linked agency records",
      key: "leafAgencies",
      actionKind: "button",
      value: formatCount(federalAgency.branchCount),
    },
    {
      ...metricVisuals.personnel,
      detail: `People linked to these agencies; ${formatCount(federalAgency.currentPersonnelCount)} current`,
      ...topicLink(federalAgency.topicPaths.personnel),
      key: "personnel",
      value: formatCount(federalAgency.personnelCount),
    },
    {
      ...metricVisuals.civilCases,
      detail: "Cases that name these agencies' personnel",
      ...topicLink(federalAgency.topicPaths["civil-cases"]),
      key: "civilCases",
      value: formatCount(federalAgency.civilCaseCount),
    },
    {
      ...metricVisuals.reports,
      detail: "Reports that name these agencies' personnel",
      ...topicLink(federalAgency.topicPaths.reports),
      key: "reports",
      value: formatCount(federalAgency.reportCount),
    },
    {
      ...metricVisuals.liabilityCosts,
      detail: "Claims, settlements, judgments, and related costs",
      key: "liabilityCosts",
      value: "$--",
    },
  ],
  pagePath: federalAgency.path,
  rows: federalAgency.branches.map((branch) => ({
    href: branch.path,
    label: branch.name,
    searchText: [
      branch.name,
      branch.address,
      branch.city,
      branch.administrativeArea,
      branch.state,
    ]
      .filter(Boolean)
      .join(" "),
    values: {
      civilCases: branch.civilCaseCount,
      location: formatLocation(branch) || branch.address || "",
      personnel: branch.personnelCount,
      reports: branch.reportCount,
    },
  })),
  rowsLabel: "Field offices",
  isFieldOfficesTable: true,
  searchLabel: "Jump to",
  searchPlaceholder: "Search field offices",
  title: `${federalAgency.name} Police Records | PoliceConduct.org`,
});

export const buildFederalAgencyTopicIndexModel = (
  federalAgencies: FederalAgencySummary[],
  kind: FederalAgencyTopicKind,
): FederalAgencyIndexModel => {
  const topic = federalTopicConfig[kind];
  const financialTopic = isFederalFinancialTopic(kind);
  const rows = federalAgencies.map((agency) => ({
    href: agency.path,
    label: agency.name,
    searchText: agency.name,
    values: {
      civilCases: agency.civilCaseCount,
      leafAgencies: agency.branchCount,
      personnel: agency.personnelCount,
      reports: agency.reportCount,
      topicValue:
        kind === "personnel"
          ? agency.personnelCount
          : kind === "reports"
            ? agency.reportCount
            : kind === "civil-cases"
              ? agency.civilCaseCount
              : "$--",
    },
  }));
  const totals = federalAgencies.reduce(
    (accumulator, agency) => ({
      ...accumulator,
      leafAgencies: accumulator.leafAgencies + agency.branchCount,
      personnel: accumulator.personnel + agency.personnelCount,
      reports: accumulator.reports + agency.reportCount,
    }),
    {
      civilCases: distinctCivilCaseIds(federalAgencies).length,
      leafAgencies: 0,
      personnel: 0,
      reports: 0,
    },
  );

  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Federal", href: "/federal/" },
      { label: topic.label, href: `/federal/${kind}/`, current: true },
    ],
    charts: topic.charts,
    columns: financialTopic
      ? [
          { key: "label", label: "Federal agency" },
          { key: "topicValue", label: topic.label, numeric: true },
        ]
      : [
          { key: "label", label: "Federal agency" },
          { key: "topicValue", label: topic.label, numeric: true },
          {
            key: "leafAgencies",
            label: metricLabels.childAgencies,
            numeric: true,
          },
          { key: "personnel", label: metricLabels.personnel, numeric: true },
          { key: "reports", label: metricLabels.reports, numeric: true },
          { key: "civilCases", label: metricLabels.civilCases, numeric: true },
        ],
    description: topic.describe("federal agencies"),
    heading: `Federal ${topic.label}`,
    metrics: topicMetricsFor(kind, totals),
    pagePath: `/federal/${kind}/`,
    rows,
    rowsLabel: `Federal ${topic.label}`,
    searchLabel: "Jump to",
    searchPlaceholder: "Search federal agencies",
    title: `Federal ${topic.label} | PoliceConduct.org`,
  };
};

export const buildFederalAgencyDetailTopicIndexModel = (
  federalAgency: FederalAgencyDetail,
  kind: FederalAgencyTopicKind,
): FederalAgencyIndexModel => {
  const topic = federalTopicConfig[kind];
  const financialTopic = isFederalFinancialTopic(kind);
  const totals = {
    civilCases: federalAgency.civilCaseCount,
    leafAgencies: federalAgency.branchCount,
    personnel: federalAgency.personnelCount,
    reports: federalAgency.reportCount,
  };

  return {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Federal", href: "/federal/" },
      { label: federalAgency.name, href: federalAgency.path },
      {
        label: topic.label,
        href: `${federalAgency.path}${kind}/`,
        current: true,
      },
    ],
    charts: topic.charts,
    columns: financialTopic
      ? [
          { key: "label", label: "Child agency" },
          { key: "topicValue", label: topic.label, numeric: true },
        ]
      : [
          { key: "label", label: "Child agency" },
          { key: "topicValue", label: topic.label, numeric: true },
          { key: "location", label: "Location" },
          { key: "personnel", label: metricLabels.personnel, numeric: true },
          { key: "reports", label: metricLabels.reports, numeric: true },
          { key: "civilCases", label: metricLabels.civilCases, numeric: true },
        ],
    description: topic.describe(`the ${federalAgency.name}`),
    heading: `${federalAgency.name} ${topic.label}`,
    metrics: topicMetricsFor(kind, totals),
    pagePath: `${federalAgency.path}${kind}/`,
    rows: federalAgency.branches.map((branch) => ({
      href: branch.path,
      label: branch.name,
      searchText: [
        branch.name,
        branch.address,
        branch.city,
        branch.administrativeArea,
        branch.state,
      ]
        .filter(Boolean)
        .join(" "),
      values: {
        civilCases: branch.civilCaseCount,
        location: formatLocation(branch) || branch.address || "",
        personnel: branch.personnelCount,
        reports: branch.reportCount,
        topicValue:
          kind === "personnel"
            ? branch.personnelCount
            : kind === "reports"
              ? branch.reportCount
              : kind === "civil-cases"
                ? branch.civilCaseCount
                : "$--",
      },
    })),
    rowsLabel: `${topic.label} by Child Agency`,
    searchLabel: "Jump to",
    searchPlaceholder: "Search child agencies",
    title: `${federalAgency.name} ${topic.label} | PoliceConduct.org`,
  };
};
