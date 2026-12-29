import {
  filterAnnotations,
  authorityAnnotations,
  paginateAnnotations,
  type AnnotationEntry,
} from "./annotation-values.js";
import { PAGE_SIZE } from "#src/lib/pagination.js";
const types = ["", "warning", "error", "correction"];
export function annotationFilters(
  entries: AnnotationEntry[],
  authorityId?: string,
) {
  const eligible =
    authorityId === undefined
      ? entries
      : authorityAnnotations(entries, authorityId);
  const providers =
    authorityId === undefined
      ? ["", ...new Set(eligible.map((entry) => entry.source_namespace))]
      : [""];
  return providers.flatMap((provider) =>
    types.map((type) => {
      const parts = [
        provider ? `source/${encodeURIComponent(provider)}` : "",
        type ? `type/${type}` : "",
      ]
        .filter(Boolean)
        .join("/");
      return {
        parts,
        provider,
        type,
        entries: filterAnnotations(eligible, provider, type),
      };
    }),
  );
}
function buildAnnotationPages(
  entries: AnnotationEntry[],
  authorityId?: string,
) {
  return annotationFilters(entries, authorityId).flatMap((filter) =>
    Array.from(
      { length: Math.max(1, Math.ceil(filter.entries.length / PAGE_SIZE)) },
      (_, index) => ({
        ...filter,
        parts: [filter.parts, index ? `page/${index + 1}` : ""]
          .filter(Boolean)
          .join("/"),
        filterParts: filter.parts,
        page: index + 1,
        pageCount: Math.max(1, Math.ceil(filter.entries.length / PAGE_SIZE)),
        rows: paginateAnnotations(filter.entries, index + 1),
      }),
    ),
  );
}
// Every caller passes the one loadDataAnnotations() collection, so the pages
// for the whole site ("") and for each authority are built once per build.
const annotationPagesByAuthority = new Map<
  string,
  ReturnType<typeof buildAnnotationPages>
>();
export function annotationPages(
  entries: AnnotationEntry[],
  authorityId?: string,
) {
  const key = authorityId ?? "";
  let pages = annotationPagesByAuthority.get(key);
  if (!pages) {
    pages = buildAnnotationPages(entries, authorityId);
    annotationPagesByAuthority.set(key, pages);
  }
  return pages;
}
export function annotationHref(base: string, parts: string) {
  return parts ? `${base}${parts}/` : base;
}
