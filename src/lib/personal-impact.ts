import {
  computeOrderImpact,
  IMPACT_ESTIMATE_CITATION,
  IMPACT_METHODOLOGY_SHORT,
  isCompletedOrderStatus,
  isExcludedOrderStatus,
  lineItemSavingsBdt,
  type ImpactOrderItem,
} from "./impact.ts";

export type PersonalImpactRange = 30 | 90 | 180 | 0;

export type PersonalImpactSourceOrder = {
  id: string;
  status?: string | null;
  total?: number | string | null;
  created_at?: string | null;
  order_items?: Array<{
    id?: string | null;
    product_id?: string | null;
    quantity?: number | null;
    price?: number | null;
    original_price?: number | null;
    products?: {
      name?: string | null;
      image_url?: string | null;
      category?: string | null;
      stock_unit?: string | null;
      original_price?: number | null;
    } | Array<{
      name?: string | null;
      image_url?: string | null;
      category?: string | null;
      stock_unit?: string | null;
      original_price?: number | null;
    }> | null;
  }> | null;
};

export type PersonalImpactLine = {
  orderId: string;
  orderStatus: string;
  createdAt: string;
  itemId: string;
  productId: string | null;
  productName: string;
  imageUrl: string | null;
  category: string | null;
  quantity: number;
  unitPaid: number;
  unitOriginal: number | null;
  hasReliableOriginal: boolean;
  savingsBdt: number;
  stockUnit: "piece" | "kg";
  eligible: boolean;
};

export type PersonalImpactHistoryRow = {
  orderId: string;
  createdAt: string;
  status: string;
  eligible: boolean;
  units: number;
  amountPaid: number;
  originalValue: number;
  savingsBdt: number;
  itemCount: number;
};

export type PersonalImpactSeriesPoint = {
  month: string;
  label: string;
  moneySaved: number;
  unitsRescued: number;
  orders: number;
  amountPaid: number;
};

export type PersonalImpactReport = {
  rangeDays: PersonalImpactRange;
  totals: {
    moneySaved: number;
    unitsRescued: number;
    completedOrders: number;
    originalValue: number;
    amountPaid: number;
    avgSavingsPerOrder: number;
    wasteKg: number;
    co2eKg: number;
    foodUnitsRescued: number;
    linesMissingOriginal: number;
  };
  series: PersonalImpactSeriesPoint[];
  recentLines: PersonalImpactLine[];
  history: PersonalImpactHistoryRow[];
  methodology: {
    savings: string;
    rescued: string;
    eligibility: string;
    environmental: string;
  };
  limitations: string[];
  citation: string;
};

export function normalizePersonalImpactRange(value: unknown): PersonalImpactRange {
  const numeric = Number(value);
  if (numeric === 30 || numeric === 90 || numeric === 180 || numeric === 0) return numeric;
  return 90;
}

type ProductEmbed = {
  name?: string | null;
  image_url?: string | null;
  category?: string | null;
  stock_unit?: string | null;
  original_price?: number | null;
} | null;

function asProduct(value: ProductEmbed | ProductEmbed[] | null | undefined): ProductEmbed {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function monthKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown";
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function monthLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  const date = new Date(`${key}-01T00:00:00.000Z`);
  return date.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

function inRange(createdAt: string, rangeDays: PersonalImpactRange, nowMs: number): boolean {
  if (rangeDays === 0) return true;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  const windowMs = rangeDays * 24 * 60 * 60 * 1000;
  return created >= nowMs - windowMs;
}

export function expandPersonalImpactLines(
  orders: readonly PersonalImpactSourceOrder[],
): PersonalImpactLine[] {
  const lines: PersonalImpactLine[] = [];

  for (const order of orders) {
    const status = String(order.status || "");
    const eligible = isCompletedOrderStatus(status);
    const createdAt = String(order.created_at || "");
    const rows = Array.isArray(order.order_items) ? order.order_items : [];

    for (const row of rows) {
      const product = asProduct(row.products);
      const quantity = Math.max(0, Number(row.quantity) || 0);
      const unitPaid = Math.max(0, Number(row.price) || 0);
      const rawOriginal = row.original_price ?? product?.original_price ?? null;
      const unitOriginal = rawOriginal == null
        ? null
        : Number(rawOriginal);
      const hasReliableOriginal = unitOriginal != null
        && Number.isFinite(unitOriginal)
        && unitOriginal > 0;
      const savingsBdt = eligible
        ? lineItemSavingsBdt({
          quantity,
          price: unitPaid,
          originalPrice: hasReliableOriginal ? unitOriginal : null,
        })
        : 0;

      lines.push({
        orderId: order.id,
        orderStatus: status,
        createdAt,
        itemId: String(row.id || `${order.id}-${lines.length}`),
        productId: typeof row.product_id === "string" ? row.product_id : null,
        productName: product?.name?.trim() || "Product",
        imageUrl: product?.image_url?.trim() || null,
        category: product?.category ?? null,
        quantity,
        unitPaid,
        unitOriginal: hasReliableOriginal ? unitOriginal : null,
        hasReliableOriginal,
        savingsBdt: Math.round(savingsBdt),
        stockUnit: product?.stock_unit === "kg" ? "kg" : "piece",
        eligible,
      });
    }
  }

  return lines;
}

function buildSeries(
  eligibleOrders: readonly PersonalImpactSourceOrder[],
  eligibleLines: readonly PersonalImpactLine[],
): PersonalImpactSeriesPoint[] {
  const byMonth = new Map<string, PersonalImpactSeriesPoint>();

  for (const order of eligibleOrders) {
    const key = monthKey(String(order.created_at || ""));
    const current = byMonth.get(key) ?? {
      month: key,
      label: monthLabel(key),
      moneySaved: 0,
      unitsRescued: 0,
      orders: 0,
      amountPaid: 0,
    };
    current.orders += 1;
    byMonth.set(key, current);
  }

  for (const line of eligibleLines) {
    const key = monthKey(line.createdAt);
    const current = byMonth.get(key) ?? {
      month: key,
      label: monthLabel(key),
      moneySaved: 0,
      unitsRescued: 0,
      orders: 0,
      amountPaid: 0,
    };
    current.moneySaved += line.savingsBdt;
    current.unitsRescued += line.quantity;
    current.amountPaid += Math.round(line.unitPaid * line.quantity);
    byMonth.set(key, current);
  }

  return [...byMonth.values()]
    .filter((point) => point.month !== "unknown")
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((point) => ({
      ...point,
      moneySaved: Math.round(point.moneySaved),
      amountPaid: Math.round(point.amountPaid),
    }));
}

function buildHistory(
  orders: readonly PersonalImpactSourceOrder[],
  lines: readonly PersonalImpactLine[],
): PersonalImpactHistoryRow[] {
  return orders
    .slice()
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
    .map((order) => {
      const status = String(order.status || "");
      const eligible = isCompletedOrderStatus(status);
      const orderLines = lines.filter((line) => line.orderId === order.id);
      const units = orderLines.reduce((sum, line) => sum + line.quantity, 0);
      const amountPaid = orderLines.reduce(
        (sum, line) => sum + line.unitPaid * line.quantity,
        0,
      );
      const originalValue = orderLines.reduce((sum, line) => {
        if (!line.hasReliableOriginal || line.unitOriginal == null) return sum;
        return sum + line.unitOriginal * line.quantity;
      }, 0);
      const savingsBdt = orderLines.reduce((sum, line) => sum + line.savingsBdt, 0);
      return {
        orderId: order.id,
        createdAt: String(order.created_at || ""),
        status,
        eligible,
        units,
        amountPaid: Math.round(amountPaid),
        originalValue: Math.round(originalValue),
        savingsBdt: Math.round(savingsBdt),
        itemCount: orderLines.length,
      };
    });
}

/**
 * Build a personal impact report from the authenticated buyer's orders.
 * Only confirmed/delivered orders contribute to savings, rescued units, and estimates.
 * Cancelled, refunded, failed, and pending orders appear in history but not totals.
 */
export function buildPersonalImpactReport(
  orders: readonly PersonalImpactSourceOrder[],
  rangeDays: PersonalImpactRange = 90,
  nowMs = Date.now(),
): PersonalImpactReport {
  const allLines = expandPersonalImpactLines(orders);
  const rangedOrders = orders.filter((order) =>
    inRange(String(order.created_at || ""), rangeDays, nowMs)
  );
  const rangedLines = allLines.filter((line) => inRange(line.createdAt, rangeDays, nowMs));
  const eligibleOrders = rangedOrders.filter((order) => isCompletedOrderStatus(order.status));
  const eligibleLines = rangedLines.filter((line) => line.eligible && line.quantity > 0);

  const impactItems: ImpactOrderItem[] = eligibleLines.map((line) => ({
    quantity: line.quantity,
    price: line.unitPaid,
    originalPrice: line.hasReliableOriginal ? line.unitOriginal : null,
    category: line.category,
    stockUnit: line.stockUnit,
  }));
  const summary = computeOrderImpact(impactItems, eligibleOrders.length);

  const originalValue = Math.round(eligibleLines.reduce((sum, line) => {
    if (!line.hasReliableOriginal || line.unitOriginal == null) return sum;
    return sum + line.unitOriginal * line.quantity;
  }, 0));
  const amountPaid = Math.round(eligibleLines.reduce(
    (sum, line) => sum + line.unitPaid * line.quantity,
    0,
  ));
  const linesMissingOriginal = eligibleLines.filter((line) => !line.hasReliableOriginal).length;
  const foodUnitsRescued = eligibleLines
    .filter((line) => (line.category || "") === "Groceries & Food")
    .reduce((sum, line) => sum + line.quantity, 0);

  const limitations: string[] = [];
  if (eligibleOrders.length === 0) {
    limitations.push("No confirmed or delivered orders in this range yet.");
  }
  if (linesMissingOriginal > 0) {
    limitations.push(
      `${linesMissingOriginal} line${linesMissingOriginal === 1 ? "" : "s"} lacked a reliable original price snapshot, so those lines contribute 0 savings.`,
    );
  }
  const excludedCount = rangedOrders.filter((order) => isExcludedOrderStatus(order.status)).length;
  if (excludedCount > 0) {
    limitations.push(
      `${excludedCount} pending, cancelled, refunded, or failed order${excludedCount === 1 ? "" : "s"} are shown in history but excluded from impact totals.`,
    );
  }

  return {
    rangeDays,
    totals: {
      moneySaved: summary.moneySaved,
      unitsRescued: summary.itemsRescued,
      completedOrders: summary.orderCount,
      originalValue,
      amountPaid,
      avgSavingsPerOrder: summary.orderCount > 0
        ? Math.round(summary.moneySaved / summary.orderCount)
        : 0,
      wasteKg: summary.wasteKg,
      co2eKg: summary.co2eKg,
      foodUnitsRescued,
      linesMissingOriginal,
    },
    series: buildSeries(eligibleOrders, eligibleLines),
    recentLines: eligibleLines
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 12),
    history: buildHistory(rangedOrders, rangedLines),
    methodology: {
      savings:
        "Savings = (historical original unit price − paid unit price) × quantity on confirmed/delivered orders. "
        + "Uses order_items.original_price snapshots when present. Missing or invalid originals contribute ৳0 savings.",
      rescued:
        "Products rescued counts purchased units on confirmed/delivered orders only. "
        + "Cancelled, refunded, failed, and pending orders are excluded.",
      eligibility:
        "Eligible statuses: confirmed, delivered. Excluded: pending, cancelled, refunded, partially_refunded, failed.",
      environmental: IMPACT_METHODOLOGY_SHORT,
    },
    limitations,
    citation: IMPACT_ESTIMATE_CITATION,
  };
}

export function emptyPersonalImpactReport(
  rangeDays: PersonalImpactRange = 90,
): PersonalImpactReport {
  return buildPersonalImpactReport([], rangeDays);
}
