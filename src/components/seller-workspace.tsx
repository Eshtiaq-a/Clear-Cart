"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { marketplaceCategories } from "@/data/categories";
import { getDemoCatalog } from "@/lib/demo-catalog";
import { computeSuggestedPrice } from "@/lib/pricing";
import {
  assessSellerInventory,
  assessSellerProductRisk,
  urgencyLabel,
} from "@/lib/seller-risk";
import {
  formatStockAmount,
  isValidStockQuantity,
  normalizeStockUnit,
  type StockUnit,
} from "@/lib/stock-unit";

type SellerProduct = {
  id: string;
  name: string;
  description: string;
  category: string;
  original_price: number;
  discounted_price: number;
  stock: number;
  stock_unit?: StockUnit | null;
  image_url: string;
  expiry_date?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
};

export function SellerWorkspace({
  isSeller,
  initialProducts = [],
}: {
  isSeller: boolean;
  initialProducts?: SellerProduct[];
}) {
  const router = useRouter();
  const [sellerEnabled, setSellerEnabled] = useState(isSeller);
  const [products, setProducts] = useState<SellerProduct[]>(initialProducts);
  const [error, setError] = useState("");
  const [isActivating, setIsActivating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: "",
    description: "",
    category: "",
    original_price: "",
    discounted_price: "",
    stock: "",
    stock_unit: "piece" as StockUnit,
    image_url: "",
    expiry_date: "",
    demand_level: "medium",
    price_floor: "",
  });

  async function loadProducts() {
    try {
      const response = await fetch("/api/seller/products");
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to load seller products");
      }
      const data = await response.json() as SellerProduct[];
      setProducts(data);
    } catch (caughtError) {
      console.error("Seller products load error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to load seller products");
    }
  }

  async function becomeSeller() {
    setError("");
    setIsActivating(true);
    try {
      const response = await fetch("/api/seller/profile", { method: "PATCH" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to become a seller");
      }
      setSellerEnabled(true);
      await loadProducts();
      router.refresh();
    } catch (caughtError) {
      console.error("Become seller error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to become a seller");
    } finally {
      setIsActivating(false);
    }
  }

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      const originalPrice = Number(form.original_price);
      const discountedPrice = Number(form.discounted_price);
      const stockValue = Number(form.stock);
      const stockUnit = normalizeStockUnit(form.stock_unit);
      const priceFloor = Number(form.price_floor);

      if (
        !form.name.trim()
        || !form.description.trim()
        || !form.category.trim()
        || !form.image_url.trim()
        || !form.expiry_date
        || !Number.isFinite(originalPrice)
        || !Number.isFinite(discountedPrice)
        || !Number.isFinite(priceFloor)
        || originalPrice <= 0
        || discountedPrice < 0
        || discountedPrice > originalPrice
        || !isValidStockQuantity(stockValue, stockUnit)
        || priceFloor < 0
      ) {
        throw new Error(
          stockUnit === "kg"
            ? "Check required fields: stock in kg can use up to 2 decimal places, and discounted price cannot exceed original."
            : "Check required fields: stock in pieces must be a whole number, and discounted price cannot exceed original.",
        );
      }

      const response = await fetch("/api/seller/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category.trim(),
          image_url: form.image_url.trim(),
          expiry_date: form.expiry_date,
          demand_level: form.demand_level,
          original_price: originalPrice,
          discounted_price: discountedPrice,
          stock: stockValue,
          stock_unit: stockUnit,
          price_floor: priceFloor,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to create product");
      }
      setForm({
        name: "",
        description: "",
        category: "",
        original_price: "",
        discounted_price: "",
        stock: "",
        stock_unit: "piece",
        image_url: "",
        expiry_date: "",
        demand_level: "medium",
        price_floor: "",
      });
      await loadProducts();
      router.refresh();
    } catch (caughtError) {
      console.error("Seller product create error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to create product");
    } finally {
      setIsSubmitting(false);
    }
  }

  const inventoryRisk = useMemo(() => assessSellerInventory(products), [products]);
  const assessmentById = useMemo(() => {
    const map = new Map(inventoryRisk.assessments.map((item) => [item.productId, item]));
    return map;
  }, [inventoryRisk.assessments]);

  const demoRiskPreview = useMemo(() => {
    if (products.length > 0) return null;
    const demoItems = getDemoCatalog()
      .filter((product) => product.expiryDate)
      .slice(0, 3)
      .map((product) => ({
        id: product.id,
        name: product.name,
        original_price: product.originalPrice,
        discounted_price: product.currentPrice,
        stock: product.remainingStock,
        expiry_date: product.expiry_date ?? product.expiryDate ?? null,
        demand_level: product.demand_level ?? "medium",
        price_floor: product.price_floor ?? 0,
      }));
    return assessSellerInventory(demoItems);
  }, [products.length]);

  const totalProducts = products.length;
  const totalStock = products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
  const potentialRevenue = products.reduce(
    (sum, product) => sum + Number(product.discounted_price || 0) * Number(product.stock || 0),
    0,
  );

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("en-BD", {
      style: "currency",
      currency: "BDT",
      maximumFractionDigits: 0,
    }).format(value);

  const showSuggestedPrice =
    form.original_price !== ""
    && form.expiry_date !== ""
    && form.stock !== ""
    && form.price_floor !== "";
  const suggestedPricing = showSuggestedPrice
    ? computeSuggestedPrice({
        original_price: Number(form.original_price),
        expiry_date: form.expiry_date,
        demand_level: form.demand_level,
        stock: Number(form.stock),
        price_floor: Number(form.price_floor),
      })
    : null;
  const draftRisk = showSuggestedPrice
    ? assessSellerProductRisk({
        id: "draft",
        name: form.name || "New product",
        original_price: Number(form.original_price),
        stock: Number(form.stock),
        expiry_date: form.expiry_date,
        demand_level: form.demand_level as "low" | "medium" | "high",
        price_floor: Number(form.price_floor),
      })
    : null;

  return (
    <section className="container page-section">
      <div className="page-intro">
        <p className="eyebrow">Seller workspace</p>
        <h1>{sellerEnabled ? "Manage your products" : "Start selling"}</h1>
        {sellerEnabled && (
          <p>See which stock is at risk of going unsold before expiry — then adjust price early.</p>
        )}
      </div>

      {error && <p className="auth-error seller-error" role="alert">{error}</p>}

      {!sellerEnabled ? (
        <div className="empty-state">
          <strong>Become a seller to publish products</strong>
          <span>You can activate seller mode for this account.</span>
          <button className="button button-primary" type="button" onClick={becomeSeller} disabled={isActivating}>
            {isActivating ? "Activating..." : "Become a seller"}
          </button>
        </div>
      ) : (
        <>
          <div className="stats-grid seller-stats" aria-label="Seller dashboard summary">
            <div className="stat-card"><span>Total products listed</span><strong>{totalProducts}</strong></div>
            <div className="stat-card"><span>Total stock remaining</span><strong>{totalStock}</strong></div>
            <div className="stat-card"><span>Potential revenue</span><strong>{formatCurrency(potentialRevenue)}</strong></div>
            <div className={`stat-card ${inventoryRisk.atRiskCount > 0 ? "stat-card-alert" : ""}`}>
              <span>At-risk SKUs</span>
              <strong>{inventoryRisk.atRiskCount}</strong>
              <small>{inventoryRisk.criticalCount} critical · {inventoryRisk.highCount} high</small>
            </div>
          </div>

          {(inventoryRisk.atRisk.length > 0 || demoRiskPreview) && (
            <div className="seller-risk-panel" aria-label="Unsold stock risk alerts">
              <div className="seller-risk-panel-head">
                <div>
                  <p className="eyebrow">Risk alerts</p>
                  <h2>
                    {products.length > 0
                      ? "Stock likely to go unsold"
                      : "Demo preview — how risk alerts look"}
                  </h2>
                  <p>
                    {products.length > 0
                      ? "Prioritized by expiry urgency, stock pressure, and demand."
                      : "Add a near-expiry product above to track your own inventory. Sample alerts below use the demo catalogue."}
                  </p>
                </div>
              </div>
              <ul className="seller-risk-list">
                {(products.length > 0 ? inventoryRisk.atRisk : demoRiskPreview!.atRisk).map((item) => (
                  <li key={item.productId} className={`seller-risk-item tone-${item.blocked ? "critical" : item.urgencyLevel}`}>
                    <div>
                      <strong>{item.productName}</strong>
                      <span>
                        {item.countdownLabel ?? "No expiry set"}
                        {" · "}
                        Risk score {item.riskScore}
                      </span>
                    </div>
                    <span className={`seller-risk-badge tone-${item.blocked ? "critical" : item.urgencyLevel}`}>
                      {urgencyLabel(item.blocked ? "blocked" : item.urgencyLevel)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h2 className="seller-form-heading">Add a product</h2>
          <form className="seller-form" onSubmit={createProduct}>
            <label>Name<input required value={form.name} onChange={(event) => updateField("name", event.target.value)} /></label>
            <label>Description<textarea required value={form.description} onChange={(event) => updateField("description", event.target.value)} /></label>
            <label>
              Category
              <input
                required
                type="text"
                list="seller-category-options"
                value={form.category}
                onChange={(event) => updateField("category", event.target.value)}
                placeholder="Start typing a category"
              />
              <datalist id="seller-category-options">
                {marketplaceCategories
                  .filter((category) => category.slug !== "all")
                  .map((category) => (
                    <option key={category.slug} value={category.name}>{category.name}</option>
                  ))}
              </datalist>
            </label>
            <label>Original price<input required type="number" min="1" step="0.01" value={form.original_price} onChange={(event) => updateField("original_price", event.target.value)} /></label>
            <label>Discounted price<input required type="number" min="0" step="0.01" value={form.discounted_price} onChange={(event) => updateField("discounted_price", event.target.value)} /></label>
            {suggestedPricing && (
              <div className="pricing-suggestion" aria-live="polite">
                {suggestedPricing.blocked ? (
                  <>
                    <strong>Pricing blocked</strong>
                    <span>{suggestedPricing.blockedReason}</span>
                  </>
                ) : (
                  <>
                    <strong>Suggested price: {formatCurrency(suggestedPricing.suggestedPrice)}</strong>
                    <small className="pricing-estimate-label">Estimate — not a guarantee</small>
                    <span>{suggestedPricing.discountPercent}% discount</span>
                    {draftRisk && (
                      <span className={`seller-risk-badge tone-${draftRisk.urgencyLevel}`}>
                        {urgencyLabel(draftRisk.urgencyLevel)} · score {draftRisk.riskScore}
                      </span>
                    )}
                    {suggestedPricing.reasons.map((reason) => <span key={reason}>{reason}</span>)}
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => updateField("discounted_price", String(suggestedPricing.suggestedPrice))}
                    >
                      Use suggested price
                    </button>
                  </>
                )}
              </div>
            )}
            <label className="seller-stock-field">
              Stock
              <div className="seller-stock-controls">
                <input
                  required
                  type="number"
                  min="0"
                  step={form.stock_unit === "kg" ? "0.01" : "1"}
                  value={form.stock}
                  onChange={(event) => updateField("stock", event.target.value)}
                  placeholder={form.stock_unit === "kg" ? "e.g. 2.5" : "e.g. 12"}
                />
                <select
                  aria-label="Stock unit"
                  value={form.stock_unit}
                  onChange={(event) => updateField("stock_unit", event.target.value)}
                >
                  <option value="piece">Pieces</option>
                  <option value="kg">Kg</option>
                </select>
              </div>
            </label>
            <label>Expiry date<input required type="date" value={form.expiry_date} onChange={(event) => updateField("expiry_date", event.target.value)} /></label>
            <label>
              Demand level
              <select value={form.demand_level} onChange={(event) => updateField("demand_level", event.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label>Price floor<input required type="number" min="0" step="0.01" value={form.price_floor} onChange={(event) => updateField("price_floor", event.target.value)} /></label>
            <label className="seller-image-field">Image URL<input required type="text" value={form.image_url} onChange={(event) => updateField("image_url", event.target.value)} /></label>
            <button className="button button-primary seller-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Adding..." : "Add product"}
            </button>
          </form>

          <div className="seller-products">
            <h2>Your products</h2>
            {products.length === 0 ? (
              <div className="empty-state"><strong>No products yet</strong><span>Add your first product above.</span></div>
            ) : (
              products.map((product) => {
                const risk = assessmentById.get(product.id);
                const tone = risk?.blocked ? "critical" : risk?.urgencyLevel ?? "low";
                return (
                  <article className="seller-product-row" key={product.id}>
                    {product.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={product.image_url} alt={product.name} />
                    ) : (
                      <div className="seller-product-placeholder" aria-hidden="true">No image</div>
                    )}
                    <div className="seller-product-info">
                      <strong>{product.name}</strong>
                      <span>{product.category}</span>
                      {risk && (
                        <span className={`seller-risk-badge tone-${tone}`}>
                          {urgencyLabel(risk.blocked ? "blocked" : risk.urgencyLevel)}
                          {risk.countdownLabel ? ` · ${risk.countdownLabel}` : ""}
                        </span>
                      )}
                    </div>
                    <div className="seller-product-pricing">
                      <span className="seller-original-price">{formatCurrency(Number(product.original_price))}</span>
                      <strong>{formatCurrency(Number(product.discounted_price))}</strong>
                    </div>
                    <div className="seller-product-stock">
                      <span>Stock</span>
                      <strong>
                        {formatStockAmount(
                          Number(product.stock),
                          normalizeStockUnit(product.stock_unit),
                        )}
                      </strong>
                      {risk && <small>Risk {risk.riskScore}</small>}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      )}
    </section>
  );
}
