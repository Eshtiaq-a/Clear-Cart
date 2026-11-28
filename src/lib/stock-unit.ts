export type StockUnit = "piece" | "kg";

export function normalizeStockUnit(value: unknown): StockUnit {
  return value === "kg" ? "kg" : "piece";
}

export function stockUnitLabel(unit: StockUnit, amount = 0): string {
  if (unit === "kg") return "kg";
  return Math.abs(amount) === 1 ? "piece" : "pieces";
}

export function formatStockAmount(amount: number, unit: StockUnit = "piece"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const display = unit === "kg"
    ? (Number.isInteger(safe) ? String(safe) : safe.toFixed(2).replace(/\.?0+$/, ""))
    : String(Math.trunc(safe));
  return `${display} ${stockUnitLabel(unit, safe)}`;
}

export function formatStockAvailability(
  amount: number,
  unit: StockUnit = "piece",
  status: "active" | "sold-out" = "active",
): string {
  if (status === "sold-out" || amount <= 0) return "Sold out";
  const lowThreshold = unit === "kg" ? 2 : 5;
  const formatted = formatStockAmount(amount, unit);
  return amount <= lowThreshold ? `Only ${formatted} left` : `${formatted} available`;
}

export function isValidStockQuantity(amount: number, unit: StockUnit): boolean {
  if (!Number.isFinite(amount) || amount < 0) return false;
  if (unit === "piece") return Number.isInteger(amount);
  // kg: allow up to 2 decimal places (tolerance for float noise)
  const scaled = amount * 100;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}
