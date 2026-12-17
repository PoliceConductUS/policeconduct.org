const FEDERAL_CATEGORY = "federal";

const parseDate = (value) => {
  if (!value) {
    return null;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const setLastmod = (map, path, value) => {
  const parsed = parseDate(value);
  if (!parsed) {
    return;
  }
  const existing = map.get(path);
  if (!existing || parsed > existing) {
    map.set(path, parsed);
  }
};

/**
 * Builds the path to last-modified map from published page_path rows. Each
 * row sets its own path. The rows of one state_path set that state's path, the
 * personnel rows set /personnel/, the federal agency rows set /federal/, and
 * the latest of those sets /.
 *
 * @param {{ path: string, page_type: string, state_path: string | null, lastmod: Date | string | null }[]} rows
 */
export const buildSitemapLastmodMapFromRows = (rows) => {
  const pathLastmods = new Map();
  const stateLastmods = new Map();

  for (const row of rows) {
    setLastmod(pathLastmods, row.path, row.lastmod);
    if (row.state_path) {
      setLastmod(stateLastmods, row.state_path, row.lastmod);
    }
    if (row.page_type === "personnel") {
      setLastmod(pathLastmods, "/personnel/", row.lastmod);
    }
    if (row.page_type === "federal_agency") {
      setLastmod(pathLastmods, `/${FEDERAL_CATEGORY}/`, row.lastmod);
    }
  }

  for (const [statePath, lastmod] of stateLastmods) {
    setLastmod(pathLastmods, statePath, lastmod);
  }

  for (const path of ["/personnel/", `/${FEDERAL_CATEGORY}/`]) {
    setLastmod(pathLastmods, "/", pathLastmods.get(path));
  }
  for (const statePath of stateLastmods.keys()) {
    setLastmod(pathLastmods, "/", pathLastmods.get(statePath));
  }

  return pathLastmods;
};

export const publishedPagePathSql = `
  select path, page_type, state_path, lastmod
  from public.page_path
  where status = 'published'
    and lastmod is not null
`;

export const buildSitemapLastmodMap = async () => {
  const { withDb } = await import("./db.js");
  const rows = await withDb(
    async (client) => (await client.query(publishedPagePathSql)).rows,
  );
  return buildSitemapLastmodMapFromRows(rows);
};
