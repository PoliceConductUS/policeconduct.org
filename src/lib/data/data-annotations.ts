import { withDb } from "../db.js";
import {
  annotationFromRecord,
  annotationRecordLabel,
  type AnnotationEntry,
} from "./annotation-values.js";
import type { PoolClient } from "pg";

type Row = Record<string, unknown>;
function required(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`Annotation owner requires ${field}.`);
  return value;
}

// An annotation attaches to one row (site_annotation.entity_kind and
// entity_id). Its link is site_annotation.record_url: the page intake names
// for that row, or null when the row has no published page.
const attachedPageSql = `
  select a.id, a.field, a.value, a.type, a.message, a.source_namespace, a.source_record_id, a.replacement_value, a.evidence, s.entity_kind, s.entity_id, s.record_url, l.label as record_label
  from public.site_annotation s
  join public.data_annotation a on a.id = s.data_annotation_id
  left join (
    select 'Agency' as entity_kind, id as entity_id, name as label from public.agency
    union all select 'CivilCase', id, title from public.civil_cases
    union all select 'FederalAgency', id, name from public.federal_agency
    union all select 'LicensingAuthority', id, name from public.licensing_authority
    union all select 'LocationPath', location_path_id, display_name from public.location_path
    union all select 'Personnel', id, concat_ws(' ', nullif(first_name, ''), nullif(middle_name, ''), nullif(last_name, ''), nullif(suffix, '')) from public.personnel
    union all select 'Review', id, title from public.reviews
  ) l on l.entity_kind = s.entity_kind and l.entity_id = s.entity_id
  order by a.id`;

export async function collectDataAnnotations(
  client: PoolClient,
): Promise<AnnotationEntry[]> {
  const rows = (await client.query<Row>(attachedPageSql)).rows;
  const entries: AnnotationEntry[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const id = required(row.id, "id");
    if (seen.has(id))
      throw new Error(`Annotation ${id} has more than one page.`);
    seen.add(id);
    const annotation = annotationFromRecord(row);
    entries.push({
      ...annotation,
      canonical_id: required(row.entity_id, "entity_id"),
      entity_kind: required(row.entity_kind, "entity_kind"),
      record_url: (row.record_url as string | null) ?? null,
      record_label: annotationRecordLabel({
        ...annotation,
        record_label: required(row.record_label, "record_label"),
      }),
      source_provider: annotation.source_namespace,
    });
  }
  const order = (entry: AnnotationEntry) =>
    [
      entry.source_namespace,
      entry.entity_kind,
      entry.canonical_id,
      entry.field,
      entry.type,
      entry.source_record_id,
      entry.message,
    ].join("\u0000");
  return entries.sort((a, b) =>
    order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0,
  );
}
let collected: Promise<AnnotationEntry[]> | undefined;
export function loadDataAnnotations() {
  collected ??= withDb(collectDataAnnotations).catch((error: unknown) => {
    collected = undefined;
    throw error;
  });
  return collected;
}
