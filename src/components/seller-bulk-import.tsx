"use client";

import { useMemo, useState } from "react";
import { parseBulkSurplusCsv } from "@/lib/bulk-csv";

const SAMPLE_CSV = `name,category,original_price,discounted_price,stock,stock_unit,expiry_date,date_type,description
Miniket Rice 5kg,Groceries & Food,450,,10,piece,2026-12-30,best_before,Surplus wholesale rice sacks
Artisan Honey Jar 250g,Groceries & Food,380,260,8,piece,2026-12-28,best_before,Unopened sealed jars
Cotton Polo Shirt,Fashion & Clothing,850,510,14,piece,,,Export surplus retail batch`;

export function SellerBulkImportPanel({
  onImported,
}: {
  onImported: () => void;
}) {
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState("");
  const [error, setError] = useState("");

  const previewRows = useMemo(() => parseBulkSurplusCsv(csvText), [csvText]);
  const validRows = useMemo(() => previewRows.filter((r) => r.valid), [previewRows]);

  async function handleFileUpload(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setResultMsg("");
    setError("");
  }

  async function publishValidBatch() {
    if (validRows.length === 0 || importing) return;
    setImporting(true);
    setError("");
    setResultMsg("");

    let created = 0;
    const failures: string[] = [];

    for (const row of validRows) {
      try {
        const res = await fetch("/api/seller/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: row.name,
            description: row.description,
            category: row.category,
            original_price: row.original_price,
            discounted_price: row.discounted_price,
            stock: row.stock,
            stock_unit: row.stock_unit,
            expiry_date: row.expiry_date,
            date_type: row.date_type,
            demand_level: "medium",
            confirm_category_change: true,
          }),
        });
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) {
          failures.push(`Line ${row.lineNumber} (${row.name}): ${body?.error || "failed"}`);
        } else {
          created += 1;
        }
      } catch {
        failures.push(`Line ${row.lineNumber} (${row.name}): network error`);
      }
    }

    setImporting(false);
    if (created > 0) {
      setResultMsg(`Published ${created} of ${validRows.length} surplus listings to the live catalog.`);
      onImported();
    }
    if (failures.length > 0) {
      setError(failures.join(" · "));
    }
  }

  return (
    <section className="bulk-csv-card" aria-label="B2B Bulk Surplus CSV Importer">
      <div className="bulk-csv-head">
        <div>
          <p className="eyebrow">B2B Inventory Sync</p>
          <h2>Bulk Surplus CSV Importer</h2>
          <p>
            Supershops, bakeries, and distributors can paste or upload a CSV sheet to validate
            expiry rules, auto-suggest clearance prices (leave discounted price blank), and publish
            up to 50 SKUs in one batch.
          </p>
        </div>
        <label className="button button-secondary bulk-file-btn">
          Upload .CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => void handleFileUpload(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>

      <textarea
        className="bulk-csv-textarea"
        rows={6}
        value={csvText}
        onChange={(e) => setCsvText(e.target.value)}
        aria-label="CSV surplus inventory rows"
      />

      {error && <p className="auth-error" role="alert">{error}</p>}
      {resultMsg && <p className="cart-confirmation" role="status">{resultMsg}</p>}

      {previewRows.length > 0 && (
        <div className="bulk-preview-table-wrap">
          <table className="bulk-preview-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Expiry</th>
                <th>Safety Gate</th>
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row) => (
                <tr key={row.lineNumber} className={row.valid ? "" : "bulk-row-invalid"}>
                  <td>{row.lineNumber}</td>
                  <td>{row.name}</td>
                  <td>{row.category}</td>
                  <td>
                    ৳{row.discounted_price} <small>(was ৳{row.original_price})</small>
                  </td>
                  <td>
                    {row.stock} {row.stock_unit}
                  </td>
                  <td>{row.expiry_date ?? "N/A"}</td>
                  <td>
                    {row.valid ? (
                      <span className="bulk-ok">✓ Ready</span>
                    ) : (
                      <span className="bulk-err">✕ {row.error}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="bulk-csv-actions">
        <span>
          <strong>{validRows.length}</strong> of {previewRows.length} row(s) passed safety &amp;
          pricing validation
        </span>
        <button
          type="button"
          className="button button-primary"
          disabled={validRows.length === 0 || importing}
          onClick={() => void publishValidBatch()}
        >
          {importing
            ? "Publishing batch…"
            : `Publish ${validRows.length} validated listing${validRows.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </section>
  );
}
