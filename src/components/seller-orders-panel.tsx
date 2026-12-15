"use client";

import { useCallback, useEffect, useState } from "react";
import type { SellerOrdersSummary, SellerOrderView } from "@/lib/seller-orders";

type Payload = {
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

export function SellerOrdersPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "action" | "pickup">("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const loadOrders = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/seller/orders");
      const body = (await res.json().catch(() => null)) as Payload | null;
      if (!res.ok || !body) {
        throw new Error(body?.error || "Unable to load incoming orders");
      }
      setData(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load incoming orders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadOrders();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [loadOrders]);

  async function transitionOrder(orderId: string, status: "confirmed" | "delivered") {
    setUpdatingId(orderId);
    setError("");
    setFeedback("");
    try {
      const res = await fetch("/api/seller/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, status }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(body?.error || "Unable to update order");
      }
      setFeedback(
        status === "confirmed"
          ? "Order confirmed and reserved for buyer fulfillment."
          : "Order marked delivered / collected!",
      );
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update order");
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) {
    return (
      <div className="empty-state">
        <strong>Loading incoming orders…</strong>
      </div>
    );
  }

  const orders = (data?.orders ?? []).filter((order) => {
    if (filter === "action") return order.status === "pending" || order.status === "confirmed";
    if (filter === "pickup") return order.fulfillmentMode === "pickup";
    return true;
  });

  const summary = data?.summary ?? {
    pendingCount: 0,
    confirmedCount: 0,
    deliveredCount: 0,
    grossRevenue: 0,
  };

  return (
    <section className="seller-orders-section" aria-label="Incoming seller orders">
      <div className="stats-grid seller-stats">
        <div className="stat-card">
          <span>Pending confirmation</span>
          <strong>{summary.pendingCount}</strong>
        </div>
        <div className="stat-card">
          <span>Confirmed / ready</span>
          <strong>{summary.confirmedCount}</strong>
        </div>
        <div className="stat-card">
          <span>Completed rescues</span>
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
            ["action", `Needs action (${summary.pendingCount + summary.confirmedCount})`],
            ["pickup", "Store Pickup QR"],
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
          <span>When shoppers place COD or Store Pickup orders for your listings, they appear here.</span>
        </div>
      ) : (
        <div className="seller-orders-list">
          {orders.map((order) => (
            <article key={order.orderId} className="seller-order-card">
              <div className="seller-order-top">
                <div>
                  <strong>{order.shortRef}</strong>
                  <span className={`seller-order-pill status-${order.status}`}>
                    {order.status}
                  </span>
                  <span className="seller-order-pill mode-pill">
                    {order.fulfillmentMode === "pickup" ? "🏪 Store Pickup" : "🚚 Cash on Delivery"}
                  </span>
                  {order.pickupCode && (
                    <span className="seller-pickup-code">Verify Code: {order.pickupCode}</span>
                  )}
                </div>
                <strong>{formatBdt(order.sellerSubtotal)}</strong>
              </div>

              <p className="seller-order-customer">
                <b>{order.recipientName}</b> · {order.recipientPhone} · {order.deliverySummary}
              </p>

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
                {order.canUpdateStatus ? (
                  <div className="seller-order-btns">
                    {order.status === "pending" && (
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={updatingId === order.orderId}
                        onClick={() => void transitionOrder(order.orderId, "confirmed")}
                      >
                        {updatingId === order.orderId ? "Confirming…" : "Confirm order"}
                      </button>
                    )}
                    {order.status === "confirmed" && (
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={updatingId === order.orderId}
                        onClick={() => void transitionOrder(order.orderId, "delivered")}
                      >
                        {updatingId === order.orderId
                          ? "Updating…"
                          : order.fulfillmentMode === "pickup"
                            ? "Verify pickup & complete"
                            : "Mark delivered"}
                      </button>
                    )}
                  </div>
                ) : (
                  (order.status === "pending" || order.status === "confirmed") && (
                    <small className="field-hint">Managed with marketplace courier ops</small>
                  )
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
