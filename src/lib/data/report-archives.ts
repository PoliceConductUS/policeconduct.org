import type { ReportArchiveRow } from "./build-payloads.js";
import type { ReportSummary } from "./types.js";

export type ReportArchiveScope = "state" | "county" | "place";

const titleFor = (
  report: ReportSummary,
  scope: ReportArchiveScope,
  parts: string[],
) => {
  const locationLabel =
    scope === "state"
      ? report.stateName
      : scope === "county"
        ? report.administrativeAreaName
        : report.placeName;
  return parts.length
    ? `Reports for ${locationLabel}, ${parts.join("-")}`
    : `Reports for ${locationLabel}`;
};

const breadcrumbsFor = (
  report: ReportSummary,
  scope: ReportArchiveScope,
  parts: string[],
) => {
  const items = [
    { label: "Home", href: "/" },
    { label: report.stateName, href: `/${report.state}/` },
  ];
  if (scope === "county" || scope === "place") {
    items.push({
      label: report.administrativeAreaName,
      href: `/${report.state}/${report.administrativeAreaSlug}/`,
    });
  }
  if (scope === "place") {
    items.push({
      label: report.placeName,
      href: `${report.locationPath}`,
    });
  }
  const reportsPath =
    scope === "state"
      ? `/${report.state}/reports/`
      : scope === "county"
        ? `/${report.state}/${report.administrativeAreaSlug}/reports/`
        : `${report.locationPath}reports/`;
  items.push({ label: "Reports", href: reportsPath });
  if (parts.length > 1) {
    items.push({ label: parts[0], href: `${reportsPath}${parts[0]}/` });
  }
  if (parts.length > 2) {
    items.push({
      label: parts[1],
      href: `${reportsPath}${parts[0]}/${parts[1]}/`,
    });
  }
  return items;
};

const scopeOf: Record<ReportArchiveRow["scopeLevel"], ReportArchiveScope> = {
  administrative_area: "county",
  place: "place",
  state: "state",
};

const paramsFor = (
  report: ReportSummary,
  scope: ReportArchiveScope,
  parts: string[],
) => ({
  category: report.state,
  administrativeArea:
    scope === "county" || scope === "place"
      ? report.administrativeAreaSlug
      : undefined,
  place: scope === "place" ? report.placeSlug : undefined,
  parts: parts.length ? parts.join("/") : undefined,
});

// The archive routes are the rows intake publishes. The date parts are the
// path segments after "reports/".
export const buildReportArchiveStaticPaths = (
  archives: ReportArchiveRow[],
  reports: ReportSummary[],
  scope: ReportArchiveScope,
) => {
  const reportsByPath = new Map(
    reports.map((report) => [report.canonicalPath, report]),
  );
  return archives
    .filter((archive) => scopeOf[archive.scopeLevel] === scope)
    .map((archive) => {
      const archiveReports = archive.reportPaths.map((path) => {
        const report = reportsByPath.get(path);
        if (!report) {
          throw new Error(
            `Report archive ${archive.path} lists ${path}, which has no report page.`,
          );
        }
        return report;
      });
      const first = archiveReports[0];
      if (!first) {
        throw new Error(`Report archive ${archive.path} lists no reports.`);
      }
      const parts = archive.path
        .slice(archive.path.indexOf("/reports/") + "/reports/".length)
        .split("/")
        .filter(Boolean);
      return {
        params: paramsFor(first, scope, parts),
        props: {
          pagePath: archive.path,
          breadcrumbs: breadcrumbsFor(first, scope, parts),
          reports: archiveReports,
          title: titleFor(first, scope, parts),
        },
      };
    });
};
