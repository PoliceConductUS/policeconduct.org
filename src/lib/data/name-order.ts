// Name ordering shared by the agency, personnel and report summary loaders.
export const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

export const compareNullable = (left?: string | null, right?: string | null) =>
  nameCollator.compare(left || "", right || "");
