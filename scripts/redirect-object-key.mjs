// File names of redirect files. A redirect file answers the request the router
// makes for a page, so its name is the page's file name.

/**
 * Throws unless `path` can be a redirect's old or new path: one leading slash, a
 * trailing slash unless the last segment holds a dot, and only characters S3
 * metadata and object keys carry unchanged.
 */
export function assertRedirectPath(path) {
  const segments = typeof path === "string" ? path.split("/") : [];
  const last = segments.at(-1);
  const valid =
    segments.length > 1 &&
    segments[0] === "" &&
    /^[\x21-\x7e]+$/.test(path) &&
    !/[%?#\\]/.test(path) &&
    (last === "" || last.includes(".")) &&
    segments
      .slice(1, -1)
      .every((segment) => segment !== "" && !/^\.{1,2}$/.test(segment)) &&
    !/^\.{1,2}$/.test(last);
  if (!valid) throw new Error(`Invalid redirect path: ${JSON.stringify(path)}`);
}

/** The path with a trailing slash, unless its last segment holds a dot. */
export const withTrailingSlash = (path) =>
  path.endsWith("/") || path.slice(path.lastIndexOf("/") + 1).includes(".")
    ? path
    : `${path}/`;

/** The file name below <folder>/redirect/ for a page path. */
export const redirectObjectKey = (path) => {
  const withSlash = withTrailingSlash(path);
  return `${withSlash}${withSlash.endsWith("/") ? "index.html" : ""}`.slice(1);
};
