import { withDb } from "#src/lib/db.js";

export const CIVIL_CASES_PAGE_SIZE = 25;

export type CivilCaseListItem = {
  id: string;
  slug: string;
  /** The case's published page_path path. */
  path: string;
  title: string;
  cause_number: string | null;
  court: string | null;
  filed_date: string;
  date_terminated: string | null;
  claims_summary: string;
};

const requireString = (
  row: Record<string, unknown>,
  fieldName: string,
  rowLabel: string,
) => {
  const value = row[fieldName];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Civil case ${rowLabel} is missing required ${fieldName}.`);
  }
  return value;
};

const requireDateString = (
  row: Record<string, unknown>,
  fieldName: string,
  rowLabel: string,
) => {
  const value = row[fieldName];
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return requireString(row, fieldName, rowLabel);
};

const toCivilCaseListItem = (
  row: Record<string, unknown>,
): CivilCaseListItem => {
  const id = requireString(row, "id", String(row.id || row.slug || "row"));

  return {
    id,
    slug: requireString(row, "slug", id),
    path: requireString(row, "path", id),
    title: requireString(row, "title", id),
    cause_number:
      typeof row.cause_number === "string" && row.cause_number.trim()
        ? row.cause_number
        : null,
    court: typeof row.court === "string" ? row.court : null,
    filed_date: requireDateString(row, "filed_date", id),
    date_terminated:
      row.date_terminated instanceof Date &&
      !Number.isNaN(row.date_terminated.getTime())
        ? row.date_terminated.toISOString().slice(0, 10)
        : typeof row.date_terminated === "string" && row.date_terminated.trim()
          ? row.date_terminated
          : null,
    claims_summary: requireString(row, "claims_summary", id),
  };
};

// The list holds the cases whose `civil_case` page_path row is published.
export const loadCivilCaseList = async (): Promise<CivilCaseListItem[]> => {
  return withDb(async (client) => {
    const result = await client.query(
      `
        select
          v.civil_case_id as id,
          v.slug,
          case_path.path,
          v.title,
          v.cause_number,
          v.court,
          v.filed_date,
          v.date_terminated,
          v.claims_summary
        from public.site_civil_case_page v
        join public.page_path case_path
          on case_path.page_type = 'civil_case'
         and case_path.entity_kind = 'CivilCase'
         and case_path.entity_id = v.civil_case_id
         and case_path.status = 'published'
        order by v.filed_date desc, v.title asc, v.cause_number asc
      `,
    );

    return result.rows.map(toCivilCaseListItem);
  });
};
