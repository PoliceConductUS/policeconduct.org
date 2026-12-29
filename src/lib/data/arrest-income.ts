/** One `income_band` row of a scope with its `household_income_band.label`. */
export type IncomeRow = { bucket: string; arrestCount: number; label: string };

/** The scope's income rows in the order given; a row with no label or count throws. */
export const incomeTable = (scopeId: string, rows: unknown[]): IncomeRow[] =>
  rows.map((row, index) => {
    const { label, arrestCount } = (row ?? {}) as Partial<IncomeRow>;
    if (typeof label !== "string" || typeof arrestCount !== "number")
      throw new Error(
        `Invalid income row ${index} for arrest scope ${scopeId}`,
      );
    return row as IncomeRow;
  });
