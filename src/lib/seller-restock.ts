import { isValidStockQuantity, normalizeStockUnit, type StockUnit } from "./stock-unit.ts";

export const MAX_SINGLE_RESTOCK = 10_000;

export type RestockComputation =
  | {
      ok: true;
      added: number;
      previousStock: number;
      nextStock: number;
      stockUnit: StockUnit;
    }
  | {
      ok: false;
      error: string;
    };

export function computeRestockedAmount(input: {
  currentStock: unknown;
  addStock: unknown;
  stockUnit?: unknown;
}): RestockComputation {
  const unit = normalizeStockUnit(
    input.stockUnit === "kg" || input.stockUnit === "piece" ? input.stockUnit : "piece",
  );
  const rawCurrent = Number(input.currentStock);
  const previousStock = Number.isFinite(rawCurrent) && rawCurrent > 0
    ? (unit === "kg" ? Math.round(rawCurrent * 100) / 100 : Math.floor(rawCurrent))
    : 0;

  const added = Number(input.addStock);
  if (!Number.isFinite(added) || added <= 0) {
    return {
      ok: false,
      error:
        unit === "kg"
          ? "Enter an amount greater than 0 kg to add to this listing."
          : "Enter at least 1 piece to add to this listing.",
    };
  }

  if (added > MAX_SINGLE_RESTOCK) {
    return {
      ok: false,
      error: `Single restock cannot exceed ${MAX_SINGLE_RESTOCK.toLocaleString("en-BD")} ${unit === "kg" ? "kg" : "pieces"}.`,
    };
  }

  if (!isValidStockQuantity(added, unit)) {
    return {
      ok: false,
      error:
        unit === "kg"
          ? "Enter restock weight in kg (up to 2 decimal places, e.g. 2.5)."
          : "Piece restock must be a positive whole number (e.g. 5).",
    };
  }

  const nextStock =
    unit === "kg"
      ? Math.round((previousStock + added) * 100) / 100
      : previousStock + added;

  return {
    ok: true,
    added,
    previousStock,
    nextStock,
    stockUnit: unit,
  };
}
