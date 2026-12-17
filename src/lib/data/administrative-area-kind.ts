export type AdministrativeAreaKind =
  | "Borough"
  | "Census Area"
  | "City"
  | "City and Borough"
  | "County"
  | "District"
  | "Municipio"
  | "Parish";

// The kind comes from the Census name stored in location_path.display_name.
export const administrativeAreaKindFor = (
  name: string,
): AdministrativeAreaKind => {
  const lowerName = name.toLowerCase();
  if (lowerName.endsWith("city and borough")) return "City and Borough";
  if (lowerName.endsWith("census area")) return "Census Area";
  if (lowerName.endsWith("county")) return "County";
  if (lowerName.endsWith("parish")) return "Parish";
  if (lowerName.endsWith("borough")) return "Borough";
  if (lowerName.endsWith("municipio")) return "Municipio";
  if (lowerName.endsWith("city")) return "City";
  if (name === "District of Columbia") return "District";
  throw new Error(`Unsupported county-equivalent label: ${name}`);
};

export const administrativeAreaPluralFor = (kind: AdministrativeAreaKind) => {
  if (kind === "City and Borough") return "Cities and Boroughs";
  if (kind === "Census Area") return "Census Areas";
  if (kind === "County") return "Counties";
  if (kind === "Parish") return "Parishes";
  if (kind === "Borough") return "Boroughs";
  if (kind === "Municipio") return "Municipios";
  if (kind === "City") return "Cities";
  if (kind === "District") return "Districts";
  throw new Error(`Unsupported county-equivalent kind: ${kind}`);
};

// A state that mixes kinds joins their plurals with " and ".
export const administrativeAreaPluralForState = (
  areas: { administrativeAreaKind: AdministrativeAreaKind }[],
) =>
  areas.length
    ? [
        ...new Set(
          areas.map((area) =>
            administrativeAreaPluralFor(area.administrativeAreaKind),
          ),
        ),
      ].join(" and ")
    : "Counties";
