import { matchCategory } from "./ai/listing-assist.ts";
import { validatePublishableListing } from "./listing-validation.ts";
import { computeSuggestedPrice } from "./pricing.ts";
import { resolveProductImageUrl } from "./product-image.ts";
import { normalizeStockUnit, type StockUnit } from "./stock-unit.ts";

export type BulkCsvRowPreview = {
  lineNumber: number;
  name: string;
  category: string;
  original_price: number;
  discounted_price: number;
  stock: number;
  stock_unit: StockUnit;
  expiry_date: string | null;
  date_type: "best_before" | "use_by";
  description: string;
  valid: boolean;
  error?: string;
};

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseBulkSurplusCsv(csvText: string): BulkCsvRowPreview[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const firstCells = splitCsvLine(lines[0]!).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.includes("name") ||
    firstCells.includes("original_price") ||
    firstCells.includes("expiry_date");

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const startLineNum = hasHeader ? 2 : 1;

  return dataLines.slice(0, 50).map((rawLine, idx) => {
    const lineNumber = startLineNum + idx;
    const cols = splitCsvLine(rawLine);
    const name = cols[0] ?? "";
    const rawCat = cols[1] ?? "";
    const category = matchCategory(rawCat || undefined, name || "product");
    const originalPrice = Number(cols[2]);
    const rawDiscounted = cols[3] !== undefined && cols[3] !== "" ? Number(cols[3]) : NaN;
    const stock = Number(cols[4]);
    const stockUnit = normalizeStockUnit(cols[5]);
    const expiryDate = cols[6]?.trim() || null;
    const dateType = cols[7]?.trim().toLowerCase() === "use_by" ? "use_by" : "best_before";
    const rawDesc = cols[8]?.trim() || "";
    const description =
      rawDesc.length >= 24
        ? rawDesc
        : `${rawDesc ? `${rawDesc} — ` : ""}${name} surplus clearance batch in ${category}. Listed via bulk inventory sync.`;

    const suggested = Number.isFinite(originalPrice) && originalPrice > 0
      ? computeSuggestedPrice({
          name,
          category,
          original_price: originalPrice,
          expiry_date: expiryDate,
          date_type: dateType,
          stock: Number.isFinite(stock) ? stock : 1,
          demand_level: "medium",
        })
      : null;

    const discountedPrice = Number.isFinite(rawDiscounted)
      ? rawDiscounted
      : suggested && !suggested.blocked && suggested.suggestedPrice > 0
        ? suggested.suggestedPrice
        : Math.round(originalPrice * 0.7);

    if (!name.trim()) {
      return {
        lineNumber,
        name: "Untitled",
        category,
        original_price: 0,
        discounted_price: 0,
        stock: 0,
        stock_unit: stockUnit,
        expiry_date: expiryDate,
        date_type: dateType,
        description,
        valid: false,
        error: "Product name is required in column 1.",
      };
    }

    if (!Number.isFinite(originalPrice) || originalPrice <= 0 || !Number.isFinite(stock) || stock <= 0) {
      return {
        lineNumber,
        name,
        category,
        original_price: Number.isFinite(originalPrice) ? originalPrice : 0,
        discounted_price: Number.isFinite(discountedPrice) ? discountedPrice : 0,
        stock: Number.isFinite(stock) ? stock : 0,
        stock_unit: stockUnit,
        expiry_date: expiryDate,
        date_type: dateType,
        description,
        valid: false,
        error: "Original price and stock must be positive numbers.",
      };
    }

    const validation = validatePublishableListing({
      name,
      description,
      category,
      original_price: originalPrice,
      discounted_price: discountedPrice,
      stock,
      stock_unit: stockUnit,
      image_url: resolveProductImageUrl(""),
      expiry_date: expiryDate,
      date_type: dateType,
      confirmCategoryChange: true,
    });

    return {
      lineNumber,
      name,
      category,
      original_price: originalPrice,
      discounted_price: discountedPrice,
      stock,
      stock_unit: stockUnit,
      expiry_date: expiryDate,
      date_type: dateType,
      description,
      valid: validation.ok,
      error: validation.ok ? undefined : validation.error,
    };
  });
}
