export type SellerOrderLineInput = {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  stock_unit: "piece" | "kg";
  quantity: number;
  price: number;
  order_status: string;
  order_created_at: string;
  delivery_name?: string | null;
  delivery_phone?: string | null;
  delivery_address?: string | null;
  total_order_lines?: number;
};

export type SellerOrderView = {
  orderId: string;
  shortRef: string;
  status: "pending" | "confirmed" | "delivered" | "cancelled" | string;
  createdAt: string;
  fulfillmentMode: "pickup" | "cod";
  pickupCode: string | null;
  recipientName: string;
  recipientPhone: string;
  deliverySummary: string;
  sellerSubtotal: number;
  isMultiSeller: boolean;
  canUpdateStatus: boolean;
  lines: Array<{
    id: string;
    productId: string;
    productName: string;
    quantity: number;
    stockUnit: "piece" | "kg";
    unitPrice: number;
    lineTotal: number;
  }>;
};

export type SellerOrdersSummary = {
  pendingCount: number;
  confirmedCount: number;
  deliveredCount: number;
  cancelledCount: number;
  grossRevenue: number;
};

const PICKUP_PREFIX_RE = /^\[STORE PICKUP(?:\s*·\s*CODE\s+([A-Z0-9-]{4,12}))?\]\s*/i;

export function derivePickupCode(orderId: string, address?: string | null): {
  mode: "pickup" | "cod";
  code: string | null;
  cleanAddress: string;
} {
  const raw = (address ?? "").trim();
  const match = raw.match(PICKUP_PREFIX_RE);
  if (match) {
    const explicit = match[1]?.toUpperCase() ?? null;
    const fallback = `PU-${orderId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
    return {
      mode: "pickup",
      code: explicit || fallback,
      cleanAddress: raw.replace(PICKUP_PREFIX_RE, "").trim() || "Store counter collection",
    };
  }
  return {
    mode: "cod",
    code: null,
    cleanAddress: raw || "Delivery address on file",
  };
}

export function aggregateSellerOrders(rows: readonly SellerOrderLineInput[]): {
  orders: SellerOrderView[];
  summary: SellerOrdersSummary;
} {
  const grouped = new Map<string, SellerOrderView>();
  const lineCountByOrder = new Map<string, number>();
  const totalOrderLinesHint = new Map<string, number>();

  for (const row of rows) {
    if (!row.order_id) continue;
    lineCountByOrder.set(row.order_id, (lineCountByOrder.get(row.order_id) ?? 0) + 1);
    if (typeof row.total_order_lines === "number" && row.total_order_lines > 0) {
      totalOrderLinesHint.set(row.order_id, row.total_order_lines);
    }

    const qty = Math.max(0, Number(row.quantity) || 0);
    const unitPrice = Math.max(0, Number(row.price) || 0);
    const lineTotal = Math.round(qty * unitPrice * 100) / 100;

    let entry = grouped.get(row.order_id);
    if (!entry) {
      const parsed = derivePickupCode(row.order_id, row.delivery_address);
      entry = {
        orderId: row.order_id,
        shortRef: `#${row.order_id.slice(0, 8).toUpperCase()}`,
        status: row.order_status || "pending",
        createdAt: row.order_created_at || "",
        fulfillmentMode: parsed.mode,
        pickupCode: parsed.code,
        recipientName: (row.delivery_name ?? "").trim() || "Clear Cart Customer",
        recipientPhone: (row.delivery_phone ?? "").trim() || "Not provided",
        deliverySummary: parsed.cleanAddress,
        sellerSubtotal: 0,
        isMultiSeller: false,
        canUpdateStatus: false,
        lines: [],
      };
      grouped.set(row.order_id, entry);
    }

    entry.lines.push({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      quantity: qty,
      stockUnit: row.stock_unit,
      unitPrice,
      lineTotal,
    });
    entry.sellerSubtotal = Math.round((entry.sellerSubtotal + lineTotal) * 100) / 100;
  }

  const orders = [...grouped.values()].map((order) => {
    const sellerCount = lineCountByOrder.get(order.orderId) ?? order.lines.length;
    const totalCount = totalOrderLinesHint.get(order.orderId) ?? sellerCount;
    const isMultiSeller = sellerCount < totalCount;
    const actionable = order.status === "pending" || order.status === "confirmed";
    return {
      ...order,
      isMultiSeller,
      canUpdateStatus: actionable,
    };
  });

  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  let pendingCount = 0;
  let confirmedCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;
  let grossRevenue = 0;

  for (const order of orders) {
    if (order.status === "pending") pendingCount += 1;
    else if (order.status === "confirmed") {
      confirmedCount += 1;
      grossRevenue += order.sellerSubtotal;
    } else if (order.status === "delivered") {
      deliveredCount += 1;
      grossRevenue += order.sellerSubtotal;
    } else if (order.status === "cancelled") {
      cancelledCount += 1;
    }
  }

  return {
    orders,
    summary: {
      pendingCount,
      confirmedCount,
      deliveredCount,
      cancelledCount,
      grossRevenue: Math.round(grossRevenue),
    },
  };
}
