export function createHandler({
  privateBucket,
  readCurrent,
  verifyPage,
  invalidate,
}) {
  return async (event) => {
    const current = await readCurrent();
    if (event.operation === "release-snapshot") {
      return {
        releaseId: current,
        roster: {
          bucket: privateBucket,
          key: "builds/" + current + "/data/dynamic.json",
        },
      };
    }
    if (event.operation !== "publish-page")
      throw new Error("Unknown release operation");
    if (current !== event.releaseId)
      throw new Error("Page belongs to a different current production release");
    const path = event.path;
    if (
      typeof path !== "string" ||
      !/^\/(?:[^/]+\/)*$/.test(path) ||
      /[\\*%?#\s]|(?:^|\/)\.{1,2}\//.test(path)
    ) {
      throw new Error("Expected a canonical page path");
    }
    const file = path + "index.html";
    await verifyPage(current + file);
    const paths = [path, file, "/" + encodeURIComponent(current) + file];
    if (path !== "/") paths.push(path.slice(0, -1));
    return { invalidationId: await invalidate(paths) };
  };
}
