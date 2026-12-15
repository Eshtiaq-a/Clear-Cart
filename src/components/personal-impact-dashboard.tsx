"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ImpactCertificateCard } from "@/components/impact-certificate";
import {
  formatCo2eKg,
  formatImpactMoney,
  formatWasteKg,
} from "@/lib/impact";
import type {
  PersonalImpactRange,
  PersonalImpactReport,
} from "@/lib/personal-impact";
import { emptyPersonalImpactReport } from "@/lib/personal-impact";

const RANGE_OPTIONS: Array<{ value: PersonalImpactRange; label: string }> = [
  { value: 30, label: "30 days" },
  { value: 90, label: "3 months" },
  { value: 180, label: "6 months" },
  { value: 0, label: "All time" },
];

function formatFullMoney(value: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatDate(iso: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function SavingsChart({ series }: { series: PersonalImpactReport["series"] }) {
  const width = 720;
  const height = 240;
  const padX = 28;
  const padY = 24;
  const maxSaved = Math.max(...series.map((point) => point.moneySaved), 1);
  const points = series.map((point, index) => {
    const x = series.length === 1
      ? width / 2
      : padX + (index * (width - padX * 2)) / Math.max(series.length - 1, 1);
    const y = height - padY - ((point.moneySaved / maxSaved) * (height - padY * 2));
    return { x, y, ...point };
  });
  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");
  const areaPath = points.length
    ? `${linePath} L${points[points.length - 1]!.x.toFixed(1)},${height - padY} L${points[0]!.x.toFixed(1)},${height - padY} Z`
    : "";
  const labelEvery = Math.max(1, Math.ceil(series.length / 6));

  if (!series.length) {
    return (
      <div className="pid-empty-inline">
        <strong>No savings trend yet</strong>
        <span>Completed orders with price snapshots will appear here over time.</span>
      </div>
    );
  }

  return (
    <svg
      className="pid-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Money saved over time by month"
    >
      <defs>
        <linearGradient id="pidSavingsFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0e5c4e" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0e5c4e" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = height - padY - ratio * (height - padY * 2);
        return (
          <line
            key={ratio}
            x1={padX}
            x2={width - padX}
            y1={y}
            y2={y}
            className="pid-chart-grid"
          />
        );
      })}
      {areaPath ? <path d={areaPath} fill="url(#pidSavingsFill)" /> : null}
      {linePath ? (
        <path
          d={linePath}
          fill="none"
          stroke="#0e5c4e"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {points.map((point, index) => (
        index % labelEvery === 0 || index === points.length - 1 ? (
          <g key={point.month}>
            <circle cx={point.x} cy={point.y} r="3.25" fill="#0e5c4e" />
            <title>{`${point.label}: ${formatFullMoney(point.moneySaved)} saved · ${point.unitsRescued} units`}</title>
            <text x={point.x} y={height - 4} textAnchor="middle" className="pid-chart-axis">
              {point.label}
            </text>
          </g>
        ) : (
          <circle key={point.month} cx={point.x} cy={point.y} r="2.5" fill="#0e5c4e">
            <title>{`${point.label}: ${formatFullMoney(point.moneySaved)} saved`}</title>
          </circle>
        )
      ))}
    </svg>
  );
}

function LoadingSkeleton() {
  return (
    <div className="pid-shell" aria-busy="true" aria-live="polite">
      <div className="pid-skeleton pid-skeleton-hero" />
      <div className="pid-metrics">
        <div className="pid-skeleton pid-skeleton-metric" />
        <div className="pid-skeleton pid-skeleton-metric" />
        <div className="pid-skeleton pid-skeleton-metric" />
      </div>
      <div className="pid-skeleton pid-skeleton-panel" />
    </div>
  );
}

export function PersonalImpactDashboard() {
  const [rangeDays, setRangeDays] = useState<PersonalImpactRange>(90);
  const [report, setReport] = useState<PersonalImpactReport>(() => emptyPersonalImpactReport(90));
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [unauthorized, setUnauthorized] = useState(false);

  const load = useCallback(async (days: PersonalImpactRange) => {
    // Yield so effect callers do not set state synchronously in the effect body.
    await Promise.resolve();
    setIsLoading(true);
    setError("");
    setUnauthorized(false);
    try {
      const response = await fetch(`/api/account/impact?days=${days}`);
      if (response.status === 401) {
        setUnauthorized(true);
        setReport(emptyPersonalImpactReport(days));
        return;
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to load personal impact");
      }
      setReport(body as PersonalImpactReport);
    } catch (caught) {
      console.error("Personal impact dashboard load error:", caught);
      setError(caught instanceof Error ? caught.message : "Unable to load personal impact");
      setReport(emptyPersonalImpactReport(days));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await load(rangeDays);
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [load, rangeDays]);

  if (isLoading) {
    return (
      <section className="container page-section pid-page">
        <header className="pid-header">
          <div>
            <p className="eyebrow">My Impact</p>
            <h1>Your Clear Cart impact</h1>
            <p>Measuring completed purchases only — pending and cancelled orders stay out of the totals.</p>
          </div>
        </header>
        <LoadingSkeleton />
      </section>
    );
  }

  if (unauthorized) {
    return (
      <section className="container page-section pid-page">
        <header className="pid-header">
          <div>
            <p className="eyebrow">My Impact</p>
            <h1>Your Clear Cart impact</h1>
          </div>
        </header>
        <div className="empty-state" role="alert">
          <strong>Sign in to view your impact</strong>
          <span>Personal impact is private to your account.</span>
          <Link className="button button-primary" href="/login">Sign in</Link>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="container page-section pid-page">
        <header className="pid-header">
          <div>
            <p className="eyebrow">My Impact</p>
            <h1>Your Clear Cart impact</h1>
          </div>
        </header>
        <div className="empty-state" role="alert">
          <strong>Impact unavailable</strong>
          <span>{error}</span>
          <button className="button button-secondary" type="button" onClick={() => void load(rangeDays)}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  const hasCompleted = report.totals.completedOrders > 0;

  return (
    <section className="container page-section pid-page">
      <header className="pid-header">
        <div>
          <p className="eyebrow">My Impact</p>
          <h1>Your Clear Cart impact</h1>
          <p>
            A private view of money saved and products rescued from your confirmed and delivered
            purchases.
          </p>
        </div>
        <div className="pid-range" role="group" aria-label="Time range">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`pid-range-btn ${rangeDays === option.value ? "is-active" : ""}`}
              onClick={() => setRangeDays(option.value)}
              aria-pressed={rangeDays === option.value}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      {!hasCompleted ? (
        <div className="empty-state pid-empty">
          <strong>No completed purchases in this range</strong>
          <span>
            Confirmed or delivered orders will unlock savings, rescued units, and monthly trends.
            Pending checkout orders are not counted yet.
          </span>
          <Link className="button button-primary" href="/search">Browse surplus finds</Link>
        </div>
      ) : (
        <>
          <section className="pid-metrics" aria-label="Primary impact summary">
            <article className="pid-metric pid-metric-primary">
              <span className="pid-metric-label">Total money saved</span>
              <strong className="pid-metric-value">{formatImpactMoney(report.totals.moneySaved)}</strong>
              <span className="pid-metric-note">
                Versus original prices on eligible lines · avg {formatFullMoney(report.totals.avgSavingsPerOrder)} / order
              </span>
            </article>
            <article className="pid-metric">
              <span className="pid-metric-label">Products rescued</span>
              <strong className="pid-metric-value">{report.totals.unitsRescued}</strong>
              <span className="pid-metric-note">Units from completed purchases</span>
            </article>
            <article className="pid-metric">
              <span className="pid-metric-label">Completed purchases</span>
              <strong className="pid-metric-value">{report.totals.completedOrders}</strong>
              <span className="pid-metric-note">Confirmed or delivered orders</span>
            </article>
          </section>

          <section className="pid-panel" aria-labelledby="pid-savings-heading">
            <div className="pid-panel-head">
              <div>
                <h2 id="pid-savings-heading">Savings analytics</h2>
                <p>Original catalogue value versus what you actually paid on eligible orders.</p>
              </div>
              <dl className="pid-inline-stats">
                <div>
                  <dt>Original value</dt>
                  <dd>{formatFullMoney(report.totals.originalValue)}</dd>
                </div>
                <div>
                  <dt>Amount paid</dt>
                  <dd>{formatFullMoney(report.totals.amountPaid)}</dd>
                </div>
              </dl>
            </div>
            <div className="pid-compare" aria-label="Original value compared with amount paid">
              <div className="pid-compare-row">
                <span>Original</span>
                <div className="pid-compare-track">
                  <span
                    className="pid-compare-fill is-original"
                    style={{
                      width: `${Math.max(
                        8,
                        report.totals.originalValue > 0
                          ? 100
                          : 0,
                      )}%`,
                    }}
                  />
                </div>
                <strong>{formatFullMoney(report.totals.originalValue)}</strong>
              </div>
              <div className="pid-compare-row">
                <span>Paid</span>
                <div className="pid-compare-track">
                  <span
                    className="pid-compare-fill is-paid"
                    style={{
                      width: `${Math.max(
                        8,
                        report.totals.originalValue > 0
                          ? (report.totals.amountPaid / report.totals.originalValue) * 100
                          : report.totals.amountPaid > 0 ? 100 : 0,
                      )}%`,
                    }}
                  />
                </div>
                <strong>{formatFullMoney(report.totals.amountPaid)}</strong>
              </div>
            </div>
            <SavingsChart series={report.series} />
            {report.series.length > 0 ? (
              <p className="pid-chart-caption">
                Monthly savings from confirmed and delivered purchases in the selected range.
              </p>
            ) : null}
          </section>

          <section className="pid-panel" aria-labelledby="pid-rescued-heading">
            <div className="pid-panel-head">
              <div>
                <h2 id="pid-rescued-heading">Products rescued</h2>
                <p>Recent eligible line items from your completed purchases.</p>
              </div>
            </div>
            {report.recentLines.length === 0 ? (
              <div className="pid-empty-inline">
                <strong>No rescued line items</strong>
                <span>Eligible completed purchases will list here.</span>
              </div>
            ) : (
              <ul className="pid-rescued-list">
                {report.recentLines.map((line) => (
                  <li key={`${line.orderId}-${line.itemId}`}>
                    {line.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={line.imageUrl} alt="" />
                    ) : (
                      <div className="pid-rescued-placeholder" aria-hidden="true" />
                    )}
                    <div className="pid-rescued-copy">
                      <strong>{line.productName}</strong>
                      <span>
                        {formatDate(line.createdAt)}
                        {line.category ? ` · ${line.category}` : ""}
                        {" · "}
                        Qty {line.quantity}
                        {line.stockUnit === "kg" ? " kg" : ""}
                      </span>
                    </div>
                    <div className="pid-rescued-money">
                      <strong>{formatFullMoney(line.unitPaid * line.quantity)}</strong>
                      <span>
                        {line.hasReliableOriginal
                          ? `Saved ${formatFullMoney(line.savingsBdt)}`
                          : "Savings unavailable"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="pid-panel" aria-labelledby="pid-history-heading">
            <div className="pid-panel-head">
              <div>
                <h2 id="pid-history-heading">Purchase history</h2>
                <p>All orders in this range, including statuses that do not count toward impact.</p>
              </div>
              <Link className="text-link" href="/account/orders">Full order list →</Link>
            </div>
            {report.history.length === 0 ? (
              <div className="pid-empty-inline">
                <strong>No purchases in this range</strong>
                <span>Try a wider time filter, or browse the marketplace to place an order.</span>
              </div>
            ) : (
              <div className="pid-history-table-wrap">
                <table className="pid-history-table">
                  <caption className="sr-only">Purchase history with savings and eligibility</caption>
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Date</th>
                      <th scope="col">Status</th>
                      <th scope="col">Units</th>
                      <th scope="col">Paid</th>
                      <th scope="col">Savings</th>
                      <th scope="col"><span className="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.history.slice(0, 25).map((row) => (
                      <tr key={row.orderId} className={row.eligible ? undefined : "is-excluded"}>
                        <td>
                          <Link href={`/orders/${row.orderId}`}>
                            {row.orderId.slice(0, 8).toUpperCase()}
                          </Link>
                        </td>
                        <td>{formatDate(row.createdAt)}</td>
                        <td>
                          <span className={`pid-status ${row.eligible ? "is-eligible" : "is-muted"}`}>
                            {row.status}
                          </span>
                        </td>
                        <td>{row.units}</td>
                        <td>{formatFullMoney(row.amountPaid)}</td>
                        <td>{row.eligible ? formatFullMoney(row.savingsBdt) : "—"}</td>
                        <td>
                          <Link className="text-link" href={`/orders/${row.orderId}`}>View</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {report.history.length > 25 ? (
                  <p className="pid-chart-caption">
                    Showing the 25 most recent orders in this range. Open My Orders for the complete list.
                  </p>
                ) : null}
              </div>
            )}
          </section>

          <section className="pid-panel pid-env" aria-labelledby="pid-env-heading">
            <div className="pid-panel-head">
              <div>
                <p className="pid-estimate-badge">Modeled estimate</p>
                <h2 id="pid-env-heading">Environmental estimates</h2>
                <p>
                  Included only for Groceries &amp; Food purchases with completed status.
                  Non-food categories contribute 0 environmental mass by design.
                </p>
              </div>
            </div>
            {report.totals.foodUnitsRescued > 0 ? (
              <>
                <div className="pid-env-grid">
                  <div>
                    <span className="pid-metric-label">Estimated food waste diverted</span>
                    <strong>{formatWasteKg(report.totals.wasteKg)}</strong>
                    <span className="pid-metric-note">
                      From {report.totals.foodUnitsRescued} grocery unit{report.totals.foodUnitsRescued === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div>
                    <span className="pid-metric-label">Estimated food-waste CO₂e</span>
                    <strong>{formatCo2eKg(report.totals.co2eKg)}</strong>
                    <span className="pid-metric-note">{report.citation}</span>
                  </div>
                </div>
                <p className="pid-methodology">{report.methodology.environmental}</p>
              </>
            ) : (
              <div className="pid-empty-inline">
                <strong>No grocery-based environmental estimate yet</strong>
                <span>
                  Environmental figures appear only after confirmed or delivered Groceries &amp; Food
                  purchases. Electronics, fashion, and other non-food categories are excluded.
                </span>
              </div>
            )}
          </section>

          <section className="pid-panel" aria-labelledby="pid-method-heading">
            <div className="pid-panel-head">
              <div>
                <h2 id="pid-method-heading">How these numbers are calculated</h2>
                <p>Transparent rules so the dashboard stays trustworthy.</p>
              </div>
            </div>
            <dl className="pid-method-list">
              <div>
                <dt>Eligibility</dt>
                <dd>{report.methodology.eligibility}</dd>
              </div>
              <div>
                <dt>Savings</dt>
                <dd>{report.methodology.savings}</dd>
              </div>
              <div>
                <dt>Products rescued</dt>
                <dd>{report.methodology.rescued}</dd>
              </div>
            </dl>
          </section>

          <ImpactCertificateCard
            unitsRescued={report.totals.unitsRescued}
            moneySaved={report.totals.moneySaved}
            wasteKg={report.totals.wasteKg}
            co2eKg={report.totals.co2eKg}
            completedOrders={report.totals.completedOrders}
          />
        </>
      )}

      {report.limitations.length > 0 && (
        <aside className="pid-limitations" aria-label="Data notes">
          <strong>Data notes</strong>
          <ul>
            {report.limitations.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </aside>
      )}
    </section>
  );
}
