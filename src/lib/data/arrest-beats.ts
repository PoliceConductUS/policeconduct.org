export type BeatBoundary = {
  code: string;
  name: string;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
};
export type BeatMap = {
  beats: (BeatBoundary & { count: number; anchor: [number, number] })[];
};

/**
 * Builds the map of one arrest scope from its beat rows, in the order given.
 * Each row is a beat's `code`, `name` and `geometry` with `count`, the scope's
 * arrests in that beat.
 */
export function buildBeatMap(rows: unknown[]): BeatMap {
  return {
    beats: rows.map((row) => {
      const { code, name, geometry, count } = (row ?? {}) as Partial<
        BeatBoundary & { count: number }
      >;
      if (
        typeof code !== "string" ||
        !code ||
        typeof name !== "string" ||
        !name
      )
        throw new Error("Invalid arrest beat boundary");
      if (
        !geometry ||
        !["Polygon", "MultiPolygon"].includes(geometry.type) ||
        !Array.isArray(geometry.coordinates) ||
        !geometry.coordinates.length
      )
        throw new Error(`Invalid arrest beat boundary ${code}`);
      if (
        typeof count !== "number" ||
        !Number.isSafeInteger(count) ||
        count < 1
      )
        throw new Error(`Invalid arrest beat count ${code}`);
      return { code, name, geometry, count, anchor: interiorPoint(geometry) };
    }),
  };
}

// A horizontal scan between vertex latitudes yields interior spans. Pairing all
// ring intersections excludes holes; choose the widest span across components.
function interiorPoint(geometry: BeatBoundary["geometry"]): [number, number] {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let best: [number, number] | undefined;
  let widest = 0;
  for (const rings of polygons) {
    const ys = [
      ...new Set(rings.flatMap((ring) => ring.map((point) => point[1]))),
    ].sort((a, b) => a - b);
    for (let yIndex = 1; yIndex < ys.length; yIndex++) {
      const y = (ys[yIndex - 1] + ys[yIndex]) / 2;
      const crossings: number[] = [];
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[j],
            b = ring[i];
          if (a[1] > y !== b[1] > y)
            crossings.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const width = crossings[i + 1] - crossings[i];
        if (width > widest) {
          widest = width;
          best = [y, (crossings[i] + crossings[i + 1]) / 2];
        }
      }
    }
  }
  if (!best)
    throw new Error("Arrest beat boundary has no interior label point");
  return best;
}
