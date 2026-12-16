"use client";

import { useCallback, useEffect, useState } from "react";
import { readInstantCache, writeInstantCache } from "@/lib/instant-cache";
import type { SellerOrdersSummary, SellerOrderView } from "@/lib/seller-orders";

export type SellerOrdersPayload = {
  orders: SellerOrderView[];
  summary: SellerOrdersSummary;
  hint?: string;
  error?: string;
};

function formatBdt(amount: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function recomputeSummary(orders: SellerOrderView[]): SellerOrdersSummary {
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
    pendingCount,
    confirmedCount,
    deliveredCount,
    cancelledCount,
    grossRevenue: Math.round(grossRevenue),
  };
}

export function SellerOrdersPanel({
  initialData = null,
  onDataChange,
  onStockRestored,
}: {
  initialData?: SellerOrdersPayload | null;
  onDataChange?: (payload: SellerOrdersPayload) => void;
  onStockRestored?: () => void;
} = {}) {
  const resolvedInitial =
    initialData ?? readInstantCache<SellerOrdersPayload>("/api/seller/orders");
  const [data, setData] = useState<SellerOrdersPayload | null>(() => resolvedInitial);
  const [loading, setLoading] = useState<boolean>(() => resolvedInitial === null);
  const [filter, setFilter] = useState<"all" | "action" | "pickup" | "cancelled">("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const loadOrders = useCallback(
    async (silent = false) => {
      await Promise.resolve();
      if (!silent) {
        setLoading(true);
      }
      setError("");
      try {
        const res = await fetch("/api/seller/orders", { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as SellerOrdersPayload | null;
        if (!res.ok || !body) {
          throw new Error(body?.error || "Unable to load incoming orders");
        }
        setData(body);
        writeInstantCache("/api/seller/orders", body);
        onDataChange?.(body);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load incoming orders");
      } finally {
        setLoading(false);
      }
    },
    [onDataChange],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadOrders(initialData !== null);
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [initialData, loadOrders]);

  async function copyDispatchInfo(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Clipboard API unavailable in non-secure contexts
    }
  }

  async function transitionOrder(
    order: SellerOrderView,
    status: "confirmed" | "delivered" | "cancelled",
  ) {
    if (status === "cancelled") {
      const ok = window.confirm(
        `Cancel order ${order.shortRef} for ${order.recipientName}? Still-sellable stock will be returned to your inventory.`,
      );
      if (!ok) return;
    }

    setUpdatingId(order.orderId);
    setError("");
    setFeedback("");

    const previousData = data;
    if (data) {
      const nextOrders = data.orders.map((entry) =>
        entry.orderId === order.orderId
          ? {
              ...entry,
              status,
              canUpdateStatus: status === "confirmed",
            }
          : entry,
      );
      const optimisticPayload: SellerOrdersPayload = {
        ...data,
        orders: nextOrders,
        summary: recomputeSummary(nextOrders),
      };
      setData(optimisticPayload);
      writeInstantCache("/api/seller/orders", optimisticPayload);
      onDataChange?.(optimisticPayload);
    }

    try {
      const res = await fetch("/api/seller/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: order.orderId, status }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        if (previousData) {
          setData(previousData);
          onDataChange?.(previousData);
        }
        throw new Error(body?.error || "Unable to update order");
      }
      setFeedback(
        status === "confirmed"
          ? `Order ${order.shortRef} confirmed and ready for dispatch to ${order.recipientName}.`
          : status === "delivered"
            ? `Order ${order.shortRef} marked delivered / collected!`
            : `Order ${order.shortRef} cancelled and eligible stock restored to your listings.`,
      );
      if (status === "cancelled") {
        onStockRestored?.();
      }
      void loadOrders(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update order");
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="seller-orders-skeleton-grid" aria-busy="true">
        <div className="motion-skeleton" style={{ height: 84 }} />
        <div className="motion-skeleton" style={{ height: 180 }} />
      </div>
    );
  }

  const orders = (data?.orders ?? []).filter((order) => {
    if (filter === "action") return order.status === "pending" || order.status === "confirmed";
    if (filter === "pickup") return order.fulfillmentMode === "pickup";
    if (filter === "cancelled") return order.status === "cancelled";
    return true;
  });

  const summary = data?.summary ?? {
    pendingCount: 0,
    confirmedCount: 0,
    deliveredCount: 0,
    cancelledCount: 0,
    grossRevenue: 0,
  };

  return (
    <section className="seller-orders-section" aria-label="Incoming seller orders and dispatch">
      <div className="stats-grid seller-stats">
        <div className="stat-card">
          <span>Pending confirmation</span>
          <strong>{summary.pendingCount}</strong>
        </div>
        <div className="stat-card">
          <span>Confirmed / dispatching</span>
          <strong>{summary.confirmedCount}</strong>
        </div>
        <div className="stat-card">
          <span>Delivered rescues</span>
          <strong>{summary.deliveredCount}</strong>
        </div>
        <div className="stat-card">
          <span>Earned order value</span>
          <strong>{formatBdt(summary.grossRevenue)}</strong>
        </div>
      </div>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {feedback && <p className="cart-confirmation" role="status">{feedback}</p>}
      {data?.hint && <p className="field-hint">{data.hint}</p>}

      <div className="urgency-chip-row" role="group" aria-label="Filter seller orders">
        {(
          [
            ["all", `All (${data?.orders.length ?? 0})`],
            ["action", `Needs dispatch (${summary.pendingCount + summary.confirmedCount})`],
            ["pickup", "Store Pickup QR"],
            ["cancelled", `Cancelled (${summary.cancelledCount ?? 0})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={filter === key ? "urgency-chip active" : "urgency-chip"}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {orders.length === 0 ? (
        <div className="empty-state">
          <strong>No orders in this view yet</strong>
          <span>When shoppers place COD or Store Pickup orders for your listings, customer and delivery details appear here.</span>
        </div>
      ) : (
        <div className="seller-orders-list">
          {orders.map((order) => {
            const hasCallablePhone = /^[+0-9][0-9\s-]{6,}$/.test(order.recipientPhone.trim());
            const fullDispatchSummary = `${order.recipientName} | ${order.recipientPhone} | ${order.deliverySummary}`;
            return (
              <article key={order.orderId} className="seller-order-card">
                <div className="seller-order-top">
                  <div className="seller-order-badges">
                    <strong>{order.shortRef}</strong>
                    <span className={`seller-order-pill status-${order.status}`}>
                      {order.status}
                    </span>
                    <span className="seller-order-pill mode-pill">
                      {order.fulfillmentMode === "pickup" ? "🏪 Store Pickup" : "🚚 Cash on Delivery"}
                    </span>
                    {order.pickupCode && (
                      <span className="seller-pickup-code">QR Code: {order.pickupCode}</span>
                    )}
                    {order.isMultiSeller && (
                      <span className="seller-order-pill">Shared cart order</span>
                    )}
                  </div>
                  <strong>{formatBdt(order.sellerSubtotal)}</strong>
                </div>

                <div className="seller-dispatch-box" aria-label="Customer and delivery address">
                  <div className="seller-dispatch-row">
                    <div>
                      <small>Ordered by</small>
                      <strong>{order.recipientName}</strong>
                    </div>
                    <div>
                      <small>Customer phone</small>
                      {hasCallablePhone ? (
                        <a className="seller-phone-link" href={`tel:${order.recipientPhone.trim()}`}>
                          📞 {order.recipientPhone}
                        </a>
                      ) : (
                        <strong>{order.recipientPhone}</strong>
                      )}
                    </div>
                  </div>
                  <div className="seller-dispatch-address">
                    <div>
                      <small>
                        {order.fulfillmentMode === "pickup"
                          ? "Pickup counter / collector note"
                          : "Deliver to address"}
                      </small>
                      <p>{order.deliverySummary}</p>
                    </div>
                    <button
                      type="button"
                      className="button button-secondary seller-copy-btn"
                      onClick={() => void copyDispatchInfo(order.orderId, fullDispatchSummary)}
                    >
                      {copiedKey === order.orderId ? "✓ Copied" : "Copy dispatch info"}
                    </button>
                  </div>
                </div>

                <ul className="seller-order-lines">
                  {order.lines.map((line) => (
                    <li key={line.id}>
                      <span>
                        {line.productName} × {line.quantity} {line.stockUnit}
                      </span>
                      <b>{formatBdt(line.lineTotal)}</b>
                    </li>
                  ))}
                </ul>

                <div className="seller-order-actions">
                  <small>
                    {order.createdAt
                      ? new Date(order.createdAt).toLocaleString("en-GB", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : ""}
                  </small>
                  {order.canUpdateStatus && (
                    <div className="seller-order-btns">
                      {order.status === "pending" && (
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={updatingId === order.orderId}
                          onClick={() => void transitionOrder(order, "confirmed")}
                        >
                          {updatingId === order.orderId ? "Saving…" : "✓ Confirm & prepare"}
                        </button>
                      )}
                      {(order.status === "pending" || order.status === "confirmed") && (
                        <button
                          type="button"
                          className={
                            order.status === "confirmed"
                              ? "button button-primary"
                              : "button button-secondary"
                          }
                          disabled={updatingId === order.orderId}
                          onClick={() => void transitionOrder(order, "delivered")}
                        >
                          {updatingId === order.orderId
                            ? "Saving…"
                            : order.fulfillmentMode === "pickup"
                              ? "✓ Verify pickup & complete"
                              : "🚚 Mark delivered"}
                        </button>
                      )}
                      {(order.status === "pending" || order.status === "confirmed") && (
                        <button
                          type="button"
                          className="button seller-cancel-order-btn"
                          disabled={updatingId === order.orderId}
                          onClick={() => void transitionOrder(order, "cancelled")}
                        >
                          ✕ Cancel order
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
