// The identity of a page is its record and the page's place below that record's
// own page. A later redirect build reads it from the old page to find where the
// page moved. See "Page identity" in
// openspec/changes/archive/2026-12-18-atomic-sha-deploys/design.md.

// page_type values of a record's own page. Every other type is a page below one.
const ownPageTypes = new Set([
  "agency",
  "civil_case",
  "federal_agency",
  "licensing_authority",
  "location",
  "personnel",
  "report",
]);

/**
 * @typedef {{ path: string; page_type: string; entity_kind: string; entity_id: string }} PagePathRow
 * @typedef {{ propertyID: string; value: string }} PageIdentity
 */

/** @param {PageIdentity} identity */
export const identityKey = ({ propertyID, value }) => `${propertyID} ${value}`;

/**
 * Identity of every page in public.page_path, by path.
 * @param {PagePathRow[]} rows
 * @returns {Map<string, PageIdentity>}
 */
export function pageIdentities(rows) {
  /** @param {PagePathRow} row */
  const recordKey = (row) => `${row.entity_kind} ${row.entity_id}`;
  /** @type {Map<string, string>} */
  const ownPaths = new Map();
  for (const row of rows) {
    if (!ownPageTypes.has(row.page_type)) continue;
    const other = ownPaths.get(recordKey(row));
    if (other !== undefined)
      throw new Error(
        `One record has two pages of its own: ${other} and ${row.path}`,
      );
    ownPaths.set(recordKey(row), row.path);
  }
  /** @type {Map<string, PageIdentity>} */
  const identities = new Map();
  /** @type {Map<string, string>} */
  const pathByIdentity = new Map();
  for (const row of rows) {
    const ownPath = ownPaths.get(recordKey(row));
    if (ownPath === undefined || !row.path.startsWith(ownPath))
      throw new Error(`${row.path} is not below its record's own page`);
    const identity = {
      propertyID: `policeconduct.org/${row.entity_kind}/${row.path.slice(ownPath.length)}`,
      value: row.entity_id,
    };
    const other = pathByIdentity.get(identityKey(identity));
    if (other !== undefined)
      throw new Error(`Two pages share one identity: ${other} and ${row.path}`);
    pathByIdentity.set(identityKey(identity), row.path);
    identities.set(row.path, identity);
  }
  return identities;
}
